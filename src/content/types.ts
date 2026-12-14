/**
 * Content model.
 *
 * Learning material is authored as typed TypeScript data. Long-form fields are
 * Markdown (GFM: tables, fenced code with a language tag, and ```mermaid
 * diagrams). Question text supports a tiny inline subset: `code`, **bold**,
 * *italic*.
 *
 * The shape is deliberately storage-agnostic so it can later be moved into
 * PostgreSQL (one row per track/module/lesson/question) without UI changes.
 */

/** Markdown string. Rendered at build time (server-side) with syntax highlighting. */
export type Markdown = string;
/** Plain text with inline `code`, **bold** and *italic* only. */
export type InlineText = string;

export type Level = "foundation" | "intermediate" | "advanced";

export interface LearningTrack {
  id: string; // kebab-case, e.g. "databases"
  title: string;
  description: string;
  /** Lucide icon name rendered by the UI (see components/track-icon.tsx). */
  icon: TrackIcon;
  modules: Module[];
}

export type TrackIcon =
  | "cpu"
  | "terminal"
  | "database"
  | "network"
  | "share"
  | "layout"
  | "code"
  | "sparkles";

export interface Module {
  id: string; // unique within the whole curriculum, e.g. "db-storage"
  title: string;
  description?: string;
  /** Authored lessons, in reading order. */
  lessons: Lesson[];
  /** Topics on the roadmap that have no lesson yet. Shown muted in Explore. */
  planned?: string[];
}

export interface Concept {
  id: string; // globally unique, kebab-case, e.g. "b-tree-index"
  name: string;
  summary: InlineText; // one sentence
}

export interface Misconception {
  myth: InlineText;
  reality: InlineText;
}

export interface DeepDive {
  title: string;
  body: Markdown;
}

export interface Lesson {
  id: string; // globally unique slug, e.g. "database-indexing"
  title: string;
  /** One-sentence hook shown in lists and search results. */
  summary: string;
  /** Estimated reading time of the core lesson (not deep dives), in minutes. 2–6. */
  minutes: number;
  level: Level;
  /** Extra search keywords (synonyms, acronyms, related terms). */
  tags: string[];
  concepts: Concept[];

  /** 1. Concept introduction — 1–2 short paragraphs. The "2-minute" version. */
  intro: Markdown;
  /** 2. Why this matters to a working engineer. */
  why: Markdown;
  /** 3. Detailed explanation. Use headings (###), lists, code, diagrams. */
  explanation: Markdown;
  /** Optional, collapsed-by-default deeper material. */
  deepDives?: DeepDive[];
  /** 4. Practical example — usually code or a worked walkthrough. */
  example: { title: string; body: Markdown };
  /** 5. Real-world engineering scenario. */
  scenario: { title: string; body: Markdown };
  /** 6. Common misconceptions. */
  misconceptions: Misconception[];
  /** 7. Knowledge check (1–5 questions). */
  questions: Question[];
  /** 8. Key takeaways — 3–5 crisp bullet sentences. */
  takeaways: InlineText[];
}

interface QuestionBase {
  id: string; // globally unique, e.g. "database-indexing-q1"
  /** Concept this question exercises (must be one of the lesson's concept ids). */
  conceptId: string;
  prompt: InlineText;
}

export interface ChoiceOption {
  text: InlineText;
  /** Why this option is right or wrong. Shown after answering. */
  explanation: InlineText;
}

export interface MultipleChoiceQuestion extends QuestionBase {
  type: "mcq";
  options: ChoiceOption[]; // exactly 4, all plausible
  answer: number; // index into options
}

export interface TrueFalseQuestion extends QuestionBase {
  type: "truefalse";
  answer: boolean;
  explanation: InlineText;
}

/**
 * A small engineering problem. The learner is asked to think first; options are
 * revealed on demand. Same answer mechanics as multiple choice.
 */
export interface ScenarioQuestion extends QuestionBase {
  type: "scenario";
  options: ChoiceOption[]; // 3–4
  answer: number;
}

/** Free-text answer, self-assessed against a reference explanation. */
export interface ShortAnswerQuestion extends QuestionBase {
  type: "short";
  reference: InlineText; // model answer, 2–4 sentences
  keyPoints: InlineText[]; // 2–4 things a good answer mentions
}

export type Question =
  | MultipleChoiceQuestion
  | TrueFalseQuestion
  | ScenarioQuestion
  | ShortAnswerQuestion;
