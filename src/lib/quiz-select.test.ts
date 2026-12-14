import { describe, expect, it } from "vitest";
import type { Question } from "@/content/types";
import { emptySnapshot } from "@/storage/schema";
import { pickQuickQuiz, pickReviewQuestions } from "./quiz-select";

const tf = (id: string, conceptId = "c"): Question => ({ id, type: "truefalse", conceptId, prompt: id, answer: true, explanation: "x" });
const short = (id: string): Question => ({ id, type: "short", conceptId: "c", prompt: id, reference: "r", keyPoints: ["k"] });

describe("question selection", () => {
  it("review puts previously missed questions first", () => {
    const data = emptySnapshot();
    data.attempts.push({ id: "a", kind: "lesson", startedAt: 0, finishedAt: 1, score: 1, total: 2, answers: [
      { questionId: "q1", lessonId: "l", conceptId: "c", value: 1 },
      { questionId: "q2", lessonId: "l", conceptId: "c", value: 0 },
    ] });
    const picked = pickReviewQuestions([tf("q1"), tf("q2"), tf("q3")], data, 2).map((q) => q.id);
    expect(picked).toEqual(["q2", "q3"]);
  });
  it("quick quiz caps per-lesson and short answers", () => {
    const bank = { a: [tf("a1"), tf("a2"), tf("a3"), short("a4")], b: [tf("b1"), short("b2"), short("b3")], c: [tf("c1")] };
    const picked = pickQuickQuiz(bank, emptySnapshot(), 5, () => 0.5);
    expect(picked).toHaveLength(5);
    const per = picked.reduce<Record<string, number>>((m, p) => ({ ...m, [p.lessonId]: (m[p.lessonId] ?? 0) + 1 }), {});
    expect(Math.max(...Object.values(per))).toBeLessThanOrEqual(2);
    expect(picked.filter((p) => p.question.type === "short").length).toBeLessThanOrEqual(1);
  });
});
