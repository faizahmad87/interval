import type { LearningTrack } from "../../types";
import { replication } from "./replication";
import { capTheorem } from "./cap-theorem";
import { idempotency } from "./idempotency";
import { retriesAndBackoff } from "./retries-and-backoff";
import { messageQueues } from "./message-queues";

const track: LearningTrack = {
  id: "distributed-systems",
  title: "Distributed Systems",
  description:
    "What changes when data and work span many machines: replication, partitions, consistency trade-offs, and building reliable systems on an unreliable network.",
  icon: "share",
  modules: [
    {
      id: "ds-data-across-machines",
      title: "Data across machines",
      description: "Why systems go distributed, and the two basic ways to spread data: copies and partitions.",
      lessons: [replication],
      planned: ["What distributed systems are", "Horizontal vs vertical scaling", "Sharding"],
    },
    {
      id: "ds-consistency",
      title: "Consistency and agreement",
      description: "What replicas can promise about the data you read, and how nodes agree despite failures.",
      lessons: [capTheorem],
      planned: ["Consistency models", "Eventual consistency", "Consensus fundamentals"],
    },
    {
      id: "ds-reliability",
      title: "Reliability on an unreliable network",
      description: "Designing for timeouts, duplicates and partial failure.",
      lessons: [idempotency, retriesAndBackoff],
      planned: ["Fault tolerance"],
    },
    {
      id: "ds-messaging",
      title: "Asynchronous messaging",
      description: "Decoupling services with queues, logs and events.",
      lessons: [messageQueues],
      planned: ["Event-driven architecture"],
    },
  ],
};

export default track;
