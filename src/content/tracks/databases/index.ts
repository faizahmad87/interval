import type { LearningTrack } from "../../types";
import { databaseIndexing } from "./database-indexing";
import { transactionsAndAcid } from "./transactions-and-acid";
import { isolationLevels } from "./isolation-levels";
import { mvcc } from "./mvcc";
import { connectionPooling } from "./connection-pooling";

const track: LearningTrack = {
  id: "databases",
  title: "Database Internals",
  description:
    "How relational databases store, find and protect data — with PostgreSQL as the running example: indexes, transactions, isolation, MVCC and connections.",
  icon: "database",
  modules: [
    {
      id: "db-storage-and-queries",
      title: "Storage and query execution",
      description: "How rows live on disk, how a query is planned and run, and how indexes avoid reading everything.",
      lessons: [databaseIndexing],
      planned: [
        "How databases store data",
        "SQL execution lifecycle",
        "B-trees and B+ trees",
        "Query execution plans",
      ],
    },
    {
      id: "db-transactions-concurrency",
      title: "Transactions and concurrency",
      description: "What transactions guarantee, which anomalies concurrency allows, and how PostgreSQL keeps readers and writers apart.",
      lessons: [transactionsAndAcid, isolationLevels, mvcc],
      planned: ["Locks"],
    },
    {
      id: "db-operating-postgres",
      title: "Running PostgreSQL",
      description: "The operational side: connections, processes and the internals that shape production behaviour.",
      lessons: [connectionPooling],
      planned: ["PostgreSQL internals"],
    },
  ],
};

export default track;
