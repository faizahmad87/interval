import type { LearningTrack } from "../../types";
import { tokensAndContextWindows } from "./tokens-and-context-windows";
import { embeddingsAndVectorSearch } from "./embeddings-and-vector-search";
import { retrievalAugmentedGeneration } from "./retrieval-augmented-generation";
import { toolCallingAndAgents } from "./tool-calling-and-agents";
import { llmEvaluations } from "./llm-evaluations";

const track: LearningTrack = {
  id: "ai-engineering",
  title: "AI Engineering",
  description:
    "Building reliable software on top of language models: how they process text, how to ground them in your data, how to give them tools, and how to measure whether they work.",
  icon: "sparkles",
  modules: [
    {
      id: "ai-llm-foundations",
      title: "LLM foundations",
      description: "What a model actually sees and how that shapes cost, latency and behaviour.",
      lessons: [tokensAndContextWindows],
      planned: ["LLM architecture fundamentals"],
    },
    {
      id: "ai-retrieval",
      title: "Retrieval and grounding",
      description: "Representing meaning as vectors and using it to give models the right context.",
      lessons: [embeddingsAndVectorSearch, retrievalAugmentedGeneration],
      planned: ["Vector databases"],
    },
    {
      id: "ai-agents",
      title: "Tools, agents and orchestration",
      description: "Letting models act through tools, and choosing between workflows and agents.",
      lessons: [toolCallingAndAgents],
      planned: ["Agent architecture", "Workflow orchestration", "State management"],
    },
    {
      id: "ai-reliability",
      title: "Reliability and evaluation",
      description: "Measuring LLM features so changes are improvements, not guesses.",
      lessons: [llmEvaluations],
      planned: ["Reliability patterns"],
    },
  ],
};

export default track;
