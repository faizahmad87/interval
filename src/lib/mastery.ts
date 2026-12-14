/**
 * Concept mastery derived from real answers only — no points, no XP.
 * Each answer is scored 1 (correct), 0.5 (partially, self-assessed) or 0.
 */
export interface ConceptMastery {
  conceptId: string;
  lessonId: string;
  attempts: number;
  score: number; // sum of answer scores
  recent: number[]; // last RECENT answer scores, oldest first
  lastAnsweredAt: number;
}

export const RECENT = 6;

export type MasteryLevel = "new" | "shaky" | "learning" | "solid";

export const MASTERY_LABEL: Record<MasteryLevel, string> = {
  new: "Not tested",
  shaky: "Shaky",
  learning: "Learning",
  solid: "Solid",
};

export function recordAnswer(
  m: ConceptMastery | undefined,
  conceptId: string,
  lessonId: string,
  value: number,
  now: number,
): ConceptMastery {
  const base: ConceptMastery = m ?? { conceptId, lessonId, attempts: 0, score: 0, recent: [], lastAnsweredAt: now };
  return {
    ...base,
    attempts: base.attempts + 1,
    score: base.score + value,
    recent: [...base.recent, value].slice(-RECENT),
    lastAnsweredAt: now,
  };
}

export function recentAccuracy(m: ConceptMastery): number {
  if (m.recent.length === 0) return 0;
  return m.recent.reduce((a, b) => a + b, 0) / m.recent.length;
}

export function masteryLevel(m: ConceptMastery | undefined): MasteryLevel {
  if (!m || m.attempts === 0) return "new";
  const acc = recentAccuracy(m);
  if (m.attempts >= 2 && acc < 0.6) return "shaky";
  if (m.attempts >= 3 && acc >= 0.8) return "solid";
  return acc < 0.5 ? "shaky" : "learning";
}
