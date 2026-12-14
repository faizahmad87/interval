import type { Lesson } from "../../types";

export const replication: Lesson = {
  id: "replication",
  title: "Replication",
  summary:
    "Keeping copies of the same data on several machines: how leader-follower works, what async replication costs you, and why failover is the hard part.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "replica",
    "read replica",
    "leader-follower",
    "primary-replica",
    "master-slave",
    "replication lag",
    "read-your-writes",
    "failover",
    "synchronous replication",
    "asynchronous replication",
    "postgres streaming replication",
    "mysql binlog",
  ],
  concepts: [
    {
      id: "leader-follower-replication",
      name: "Leader-follower replication",
      summary: "One node accepts writes and streams an ordered change log to followers, which apply it and serve reads.",
    },
    {
      id: "sync-vs-async-replication",
      name: "Synchronous vs asynchronous replication",
      summary: "Whether the leader waits for followers to confirm a write before acknowledging it to the client.",
    },
    {
      id: "replication-lag-read-your-writes",
      name: "Replication lag and read-your-writes",
      summary: "Followers trail the leader, so a client can write and then fail to see its own write on a replica.",
    },
    {
      id: "replication-failover",
      name: "Failover",
      summary: "Promoting a follower to leader when the leader fails, with risks of lost writes and split brain.",
    },
  ],

  intro: `**Replication** means keeping a copy of the same data on several machines. The most common setup is **leader-follower** (also called primary-replica): one node, the leader, accepts all writes and sends a stream of changes to the followers, which apply them in the same order and can serve reads.

You replicate for three reasons: **availability** (if the leader dies, a follower can take over), **read scaling** (spread reads across replicas), and **latency** (put a replica near users). The cost is that the copies are never perfectly in sync, and every design choice is about how much out-of-sync you can tolerate.`,

  why: `Almost every production database you touch is replicated: a managed PostgreSQL or MySQL with read replicas, a Redis with a replica, a multi-AZ RDS instance. Bugs like "the user saved their profile, refreshed, and saw the old value" or "we lost the last few seconds of orders during a failover" come straight from replication behaviour. Knowing whether your replicas are synchronous, how far behind they run, and what happens on failover tells you which reads are safe to send where.`,

  explanation: `### How leader-follower replication works

The leader writes every change to its log — the WAL in PostgreSQL, the binlog in MySQL — and ships that log to each follower. Followers replay the log in order, so they pass through exactly the same sequence of states as the leader, just later.

\`\`\`mermaid
graph LR
  C["App (writes)"] --> L["Leader"]
  L -->|"WAL / binlog stream"| F1["Follower 1"]
  L -->|"WAL / binlog stream"| F2["Follower 2"]
  R["App (reads)"] --> F1
  R --> F2
\`\`\`

Only the leader accepts writes, so there are no write conflicts to resolve. That simplicity is why this is the default in PostgreSQL, MySQL, SQL Server, MongoDB replica sets and Redis.

### Synchronous vs asynchronous

The key question is **when the leader tells the client "committed"**.

| Mode | Leader acknowledges after… | Durability on leader loss | Write latency |
| --- | --- | --- | --- |
| Asynchronous | Writing its own log | Recent writes can be lost | Lowest |
| Synchronous | At least one follower confirms | No acknowledged writes lost | + one network round trip |
| Semi-synchronous (MySQL) | One follower has *received* the event into its relay log | Safe, unless it times out and silently degrades to async | + one round trip |

Fully synchronous to *all* followers is rare: one slow or dead follower would block every write. A common compromise is **one synchronous follower, the rest async**. In PostgreSQL this is \`synchronous_standby_names\` plus \`synchronous_commit\`; with \`synchronous_commit = on\` the standby must flush the WAL to disk, and \`remote_apply\` additionally waits until the change is visible to queries on the standby.

Most deployments default to **asynchronous**, which means your replicas are always somewhat behind.

### Replication lag

**Replication lag** is how far a follower trails the leader. In a healthy system on the same network it is typically milliseconds. It grows to seconds or minutes under heavy write bursts, long-running queries on the replica that conflict with replay, large transactions, or network trouble.

Lag creates anomalies that look like bugs:

- **Read-your-writes violation:** a user updates their email (write goes to the leader), the next page load reads from a lagging replica and shows the old email.
- **Monotonic reads violation:** two consecutive reads hit different replicas; the second one is further behind, so data appears to go *backwards in time*.

### Getting read-your-writes

Common techniques, from simplest to most precise:

1. **Read from the leader after a write.** Route a user's reads to the leader for, say, a few seconds after they write, or always read "own data" (their profile) from the leader.
2. **Pin a session to one replica** — gives monotonic reads, not read-your-writes.
3. **Track the log position.** After a write, record the leader's log position (in PostgreSQL, \`pg_current_wal_lsn()\`). Before reading from a replica, check that it has replayed at least that far (\`pg_last_wal_replay_lsn()\`), otherwise wait or fall back to the leader.

### Failover

When the leader dies, a follower must be promoted. Doing this safely involves three hard decisions:

- **Detecting failure.** You only have timeouts. Too short and a GC pause or network blip triggers an unnecessary failover; too long and you are down for longer.
- **Choosing the new leader.** Pick the most up-to-date follower. With async replication, any writes the old leader acknowledged but never shipped are **lost**.
- **Fencing the old leader.** If the old leader was only partitioned, not dead, it may still accept writes. Two nodes accepting writes is **split brain**. Tools like Patroni (PostgreSQL) use a consensus store (etcd, Consul) to hold a leader lease, so only one node can believe it is leader.`,

  deepDives: [
    {
      title: "Multi-leader and leaderless replication",
      body: `Leader-follower is not the only model.

**Multi-leader**: several nodes accept writes (for example one per region) and replicate to each other. Writes are local and fast, but two leaders can modify the same row concurrently, so you need **conflict resolution**: last-write-wins by timestamp (silently drops data), application-level merge, or CRDTs. Used in some multi-region MySQL setups and in offline-first apps.

**Leaderless** (Dynamo-style: Cassandra, Riak, DynamoDB internally): the client or a coordinator writes to several replicas and reads from several. With \`N\` replicas, a write that waits for \`W\` acknowledgements and a read that queries \`R\` replicas will overlap on at least one up-to-date replica when \`W + R > N\` — for example \`N=3, W=2, R=2\`. Even then, edge cases (sloppy quorums, concurrent writes, failed writes that partially succeeded) mean this is not linearizable by default.`,
    },
    {
      title: "Why replica queries can be cancelled in PostgreSQL",
      body: `A hot standby replays WAL from the leader. If replay needs to remove row versions (because \`VACUUM\` on the leader cleaned them up) that a long query on the standby is still reading, PostgreSQL must choose: pause replay (lag grows) or cancel the query.

\`max_standby_streaming_delay\` (default 30 s) bounds how long replay waits before cancelling the conflicting query with \`ERROR: canceling statement due to conflict with recovery\`. Setting \`hot_standby_feedback = on\` makes the standby tell the leader which rows it still needs, which prevents those cancellations at the cost of table bloat on the leader. Analytics queries on a replica are a classic source of either lag or cancelled queries.`,
    },
  ],

  example: {
    title: "Measuring lag and enforcing read-your-writes in PostgreSQL",
    body: `On the leader, see how far each standby is behind:

\`\`\`sql
SELECT application_name, state, sync_state,
       write_lag, flush_lag, replay_lag
FROM pg_stat_replication;

--  application_name | state     | sync_state | write_lag       | flush_lag       | replay_lag
-- ------------------+-----------+------------+-----------------+-----------------+----------------
--  replica-a        | streaming | sync       | 00:00:00.000412 | 00:00:00.000981 | 00:00:00.001240
--  replica-b        | streaming | async      | 00:00:00.000530 | 00:00:00.001102 | 00:00:02.318004
\`\`\`

\`replica-b\` has received the WAL but is 2.3 s behind in *applying* it — reads there are stale by that much.

A read-your-writes helper that uses the log position:

\`\`\`ts
async function updateEmail(userId: string, email: string) {
  await leader.query("UPDATE users SET email = $1 WHERE id = $2", [email, userId]);
  // After the commit: the leader's WAL position is now past our commit record.
  const { rows } = await leader.query("SELECT pg_current_wal_lsn() AS lsn");
  session.minLsn = rows[0].lsn; // remember how far the replica must be
}

async function readUser(userId: string) {
  const { rows } = await replica.query(
    "SELECT pg_last_wal_replay_lsn() >= $1::pg_lsn AS caught_up",
    [session.minLsn ?? "0/0"],
  );
  const db = rows[0].caught_up ? replica : leader; // fall back if behind
  return db.query("SELECT * FROM users WHERE id = $1", [userId]);
}
\`\`\``,
  },

  scenario: {
    title: "Orders that vanished after a failover",
    body: `An e-commerce team ran PostgreSQL with two async replicas and automated failover. During a hardware failure the leader died and a replica was promoted within 30 seconds. The next morning finance found ~40 orders that customers had confirmation emails for but that did not exist in the database.

**What happened:** under async replication the leader acknowledged those commits before shipping their WAL. When it died, the promoted replica was about 1.5 s behind; those writes existed only on the dead machine's disk.

**The fix:** they configured one replica as synchronous (\`synchronous_standby_names = 'ANY 1 (replica_a, replica_b)'\`) so every acknowledged commit exists on at least two machines, accepting roughly 1 ms of extra write latency within the same region. Failover tooling was set to only promote a standby that was in sync. They also moved the confirmation email to run off a committed outbox row rather than inline with the request.`,
  },

  misconceptions: [
    {
      myth: "Read replicas always return the latest data, just from a different machine.",
      reality:
        "With asynchronous replication, which is the default almost everywhere, replicas are behind by milliseconds to minutes. Any read from a replica may be stale.",
    },
    {
      myth: "Having a replica means no committed data can be lost when the leader dies.",
      reality:
        "Only synchronous replication guarantees that. With async replication, writes acknowledged by the leader but not yet shipped are lost on failover.",
    },
    {
      myth: "Failover is just pointing the app at a different host.",
      reality:
        "Safe failover needs reliable failure detection, choosing the most up-to-date follower, and fencing the old leader so it cannot keep accepting writes (split brain).",
    },
  ],

  questions: [
    {
      id: "replication-q1",
      type: "mcq",
      conceptId: "sync-vs-async-replication",
      prompt: "What is the main cost of making a follower **synchronous** in leader-follower replication?",
      options: [
        {
          text: "Reads from that follower become slower.",
          explanation:
            "Read latency on the follower is unaffected. Synchronous mode changes when the leader acknowledges writes.",
        },
        {
          text: "Every write waits for an extra network round trip, and writes stall if that follower is unavailable.",
          explanation:
            "Correct. The leader cannot acknowledge until the follower confirms, so write latency rises and availability depends on the sync follower (unless the setup can fall back to another).",
        },
        {
          text: "The follower can no longer serve reads.",
          explanation:
            "Synchronous standbys can still serve reads in PostgreSQL and MySQL. Synchronous replication is about write durability.",
        },
        {
          text: "Conflicts between the leader and follower must be resolved manually.",
          explanation:
            "Leader-follower has one writer, so there are no write conflicts regardless of sync mode. Conflicts are a multi-leader problem.",
        },
      ],
      answer: 1,
    },
    {
      id: "replication-q2",
      type: "scenario",
      conceptId: "replication-lag-read-your-writes",
      prompt:
        "Users report that after changing their display name, the settings page sometimes shows the old name for a second or two. All reads go to async read replicas. What is the most targeted fix?",
      options: [
        {
          text: "Route reads of the user's own profile to the leader, or to a replica only once it has replayed past the write's log position.",
          explanation:
            "Correct. This gives read-your-writes for the data the user just changed, while other reads still use replicas.",
        },
        {
          text: "Add more read replicas to reduce load.",
          explanation:
            "More replicas don't remove lag; any async replica can still be behind the leader at the moment of the read.",
        },
        {
          text: "Put a cache in front of the replicas.",
          explanation:
            "A cache adds another layer of staleness unless it is updated on write. It does not address reading from a lagging replica.",
        },
        {
          text: "Switch all reads to the leader permanently.",
          explanation:
            "This works but throws away the read scaling the replicas exist for. A targeted rule is better.",
        },
      ],
      answer: 0,
    },
    {
      id: "replication-q3",
      type: "truefalse",
      conceptId: "replication-failover",
      prompt:
        "During failover, if the old leader was only network-partitioned rather than crashed, it is safe to let it keep running because the app now points at the new leader.",
      answer: false,
      explanation:
        "False. Clients with stale connections or config may still write to the old leader, creating split brain. The old leader must be fenced, for example by a lease in a consensus store or by cutting it off at the network or storage level.",
    },
    {
      id: "replication-q4",
      type: "short",
      conceptId: "leader-follower-replication",
      prompt: "Why does leader-follower replication avoid write conflicts, and what does it give up to do so?",
      reference:
        "Only the leader accepts writes, and followers apply its log in the same order, so there is a single serial history and no concurrent writes to reconcile. The trade-off is that all write throughput and write availability depend on one node: writes from far-away regions pay the round trip to the leader, and while the leader is down, writes are unavailable until failover completes.",
      keyPoints: [
        "Single writer produces one ordered log",
        "Followers replay the same order",
        "Write throughput limited to one node",
        "Writes unavailable during leader failure until failover",
      ],
    },
  ],

  takeaways: [
    "Leader-follower replication sends one ordered change log from a single writer to read-only followers.",
    "Asynchronous replication is the common default: fast writes, but replicas lag and acknowledged writes can be lost on failover.",
    "Replica reads can be stale; get read-your-writes by reading from the leader or waiting for the replica to reach the write's log position.",
    "Failover is risky: detect failure with care, promote the most up-to-date follower, and fence the old leader to prevent split brain.",
  ],
};
