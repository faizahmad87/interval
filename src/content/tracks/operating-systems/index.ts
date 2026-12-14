import type { LearningTrack } from "../../types";
import { raceConditions } from "./race-conditions";
import { mutexesAndSemaphores } from "./mutexes-and-semaphores";
import { deadlocks } from "./deadlocks";
import { systemCalls } from "./system-calls";
import { pagingAndVirtualMemory } from "./paging-and-virtual-memory";

const track: LearningTrack = {
  id: "operating-systems",
  title: "Operating Systems",
  description:
    "What the kernel does for your programs: processes and scheduling, concurrency and synchronization, memory management, system calls and file systems.",
  icon: "terminal",
  modules: [
    {
      id: "os-processes",
      title: "Processes and the kernel boundary",
      description: "How programs run under the OS and how they ask the kernel for help.",
      lessons: [systemCalls],
      planned: ["Process lifecycle", "Scheduling algorithms"],
    },
    {
      id: "os-concurrency",
      title: "Concurrency and synchronization",
      description: "Sharing state safely between threads and processes, and what goes wrong when you don't.",
      lessons: [raceConditions, mutexesAndSemaphores, deadlocks],
      planned: ["Threads and concurrency"],
    },
    {
      id: "os-memory-storage",
      title: "Memory and storage",
      description: "How the kernel manages memory and persistent data on behalf of processes.",
      lessons: [pagingAndVirtualMemory],
      planned: ["Memory management", "File systems"],
    },
  ],
};

export default track;
