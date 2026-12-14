import type { LearningTrack } from "../../types";
import { numberSystemsAndBinary } from "./number-systems-and-binary";
import { memoryHierarchy } from "./memory-hierarchy";
import { stackVsHeap } from "./stack-vs-heap";
import { processesAndThreads } from "./processes-and-threads";
import { garbageCollection } from "./garbage-collection";

const track: LearningTrack = {
  id: "cs-fundamentals",
  title: "Computer Science Fundamentals",
  description:
    "How the machine actually runs your code: data representation, the CPU and memory hierarchy, processes and threads, and how runtimes manage memory.",
  icon: "cpu",
  modules: [
    {
      id: "csf-hardware",
      title: "Data and hardware",
      description: "How numbers are represented and how the CPU and memory hierarchy execute code.",
      lessons: [numberSystemsAndBinary, memoryHierarchy],
      planned: ["Computer architecture", "CPU and instruction execution"],
    },
    {
      id: "csf-execution",
      title: "Processes and execution",
      description: "How programs run as processes and threads, and how the OS shares CPUs between them.",
      lessons: [processesAndThreads],
      planned: ["CPU scheduling"],
    },
    {
      id: "csf-memory-management",
      title: "Memory management",
      description: "Where program data lives and how it is allocated and reclaimed.",
      lessons: [stackVsHeap, garbageCollection],
      planned: ["Virtual memory"],
    },
  ],
};

export default track;
