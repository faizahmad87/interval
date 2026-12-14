import type { LearningTrack } from "../../types";
import { solidPrinciples } from "./solid-principles";
import { dependencyInjection } from "./dependency-injection";
import { testingPyramid } from "./testing-pyramid";
import { gitInternals } from "./git-internals";
import { loggingAndObservability } from "./logging-and-observability";

const track: LearningTrack = {
  id: "software-engineering",
  title: "Software Engineering",
  description:
    "Design principles, testing, version control and operating software in production: the craft that keeps code cheap to change and safe to run.",
  icon: "code",
  modules: [
    {
      id: "swe-design",
      title: "Code design",
      description: "Structuring code so that changes stay local and dependencies stay explicit.",
      lessons: [solidPrinciples, dependencyInjection],
      planned: ["OOP fundamentals", "Design patterns", "Clean code", "Clean architecture"],
    },
    {
      id: "swe-testing",
      title: "Testing",
      description: "Choosing the right kind of test for each kind of bug.",
      lessons: [testingPyramid],
      planned: ["Unit testing", "Integration testing", "End-to-end testing"],
    },
    {
      id: "swe-delivery",
      title: "Version control and delivery",
      description: "How Git really stores history, and how code gets from a commit to production.",
      lessons: [gitInternals],
      planned: ["CI/CD"],
    },
    {
      id: "swe-production",
      title: "Running in production",
      description: "Seeing, debugging and securing software once it's live.",
      lessons: [loggingAndObservability],
      planned: ["Debugging and profiling", "Security fundamentals"],
    },
  ],
};

export default track;
