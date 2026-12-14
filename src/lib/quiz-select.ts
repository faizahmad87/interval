import type { Question } from "@/content/types";
import type { ProgressSnapshot } from "@/storage/schema";
import { masteryLevel } from "./mastery";

/** Most recent answer value per question id. */
export function lastAnswers(data: ProgressSnapshot): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of [...data.attempts].sort((x, y) => x.finishedAt - y.finishedAt))
    for (const ans of a.answers) out.set(ans.questionId, ans.value);
  return out;
}

/** Up to `n` questions for revising one lesson: previously-missed first, never-seen next. */
export function pickReviewQuestions(questions: Question[], data: ProgressSnapshot, n = 3): Question[] {
  const last = lastAnswers(data);
  const rank = (q: Question) => {
    const v = last.get(q.id);
    const seen = v === undefined ? 0.5 : v; // unseen sits between missed and correct
    return seen + (q.type === "short" ? 0.3 : 0);
  };
  return [...questions].sort((a, b) => rank(a) - rank(b)).slice(0, n);
}

export interface PickedQuestion {
  question: Question;
  lessonId: string;
}

/**
 * Quick-quiz selection across lessons the learner has touched (or the whole
 * curriculum if they haven't started yet), biased towards weak concepts and
 * previously missed questions, at most 2 per lesson and 1 short-answer.
 */
export function pickQuickQuiz(
  bank: Record<string, Question[]>,
  data: ProgressSnapshot,
  n = 5,
  rand: () => number = Math.random,
): PickedQuestion[] {
  const touched = Object.keys(data.lessons).filter((id) => bank[id]);
  const lessonIds = touched.length >= 2 ? touched : Object.keys(bank);
  const last = lastAnswers(data);
  const scored = lessonIds.flatMap((lessonId) =>
    bank[lessonId].map((question) => {
      let score = rand();
      if (masteryLevel(data.mastery[question.conceptId]) === "shaky") score += 1.5;
      const v = last.get(question.id);
      if (v !== undefined) score += v < 1 ? 1 : -0.7;
      return { question, lessonId, score };
    }),
  );
  scored.sort((a, b) => b.score - a.score);
  const perLesson = new Map<string, number>();
  let shorts = 0;
  const out: PickedQuestion[] = [];
  for (const s of scored) {
    if (out.length >= n) break;
    if ((perLesson.get(s.lessonId) ?? 0) >= 2) continue;
    if (s.question.type === "short" && shorts >= 1) continue;
    perLesson.set(s.lessonId, (perLesson.get(s.lessonId) ?? 0) + 1);
    if (s.question.type === "short") shorts++;
    out.push({ question: s.question, lessonId: s.lessonId });
  }
  return out;
}
