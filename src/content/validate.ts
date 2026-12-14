import type { LearningTrack, Question } from "./types";

/**
 * Structural checks for authored content. Returns a list of human-readable
 * problems; an empty list means the curriculum is valid.
 */
export function validateCurriculum(tracks: LearningTrack[]): string[] {
  const errors: string[] = [];
  const seen = { track: new Set<string>(), module: new Set<string>(), lesson: new Set<string>(), concept: new Set<string>(), question: new Set<string>() };
  const unique = (kind: keyof typeof seen, id: string, where: string) => {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) errors.push(`${where}: ${kind} id "${id}" is not kebab-case`);
    if (seen[kind].has(id)) errors.push(`${where}: duplicate ${kind} id "${id}"`);
    seen[kind].add(id);
  };

  for (const track of tracks) {
    unique("track", track.id, track.id);
    if (track.modules.length === 0) errors.push(`${track.id}: has no modules`);
    for (const mod of track.modules) {
      unique("module", mod.id, `${track.id}/${mod.id}`);
      for (const lesson of mod.lessons) {
        const where = `${track.id}/${mod.id}/${lesson.id}`;
        unique("lesson", lesson.id, where);
        if (lesson.minutes < 2 || lesson.minutes > 8) errors.push(`${where}: minutes should be 2–8`);
        if (lesson.concepts.length === 0) errors.push(`${where}: needs at least one concept`);
        for (const c of lesson.concepts) unique("concept", c.id, where);
        for (const field of ["intro", "why", "explanation"] as const) {
          if (!lesson[field]?.trim()) errors.push(`${where}: empty ${field}`);
        }
        if (!lesson.example?.body?.trim()) errors.push(`${where}: empty example`);
        if (!lesson.scenario?.body?.trim()) errors.push(`${where}: empty scenario`);
        if (lesson.misconceptions.length === 0) errors.push(`${where}: needs misconceptions`);
        if (lesson.takeaways.length < 2) errors.push(`${where}: needs at least 2 takeaways`);
        if (lesson.questions.length < 1 || lesson.questions.length > 6) errors.push(`${where}: needs 1–6 questions`);
        const conceptIds = new Set(lesson.concepts.map((c) => c.id));
        for (const q of lesson.questions) {
          unique("question", q.id, where);
          errors.push(...validateQuestion(q, conceptIds).map((e) => `${where}/${q.id}: ${e}`));
        }
      }
    }
  }
  return errors;
}

function validateQuestion(q: Question, conceptIds: Set<string>): string[] {
  const errors: string[] = [];
  if (!conceptIds.has(q.conceptId)) errors.push(`conceptId "${q.conceptId}" is not a concept of this lesson`);
  if (!q.prompt.trim()) errors.push("empty prompt");
  switch (q.type) {
    case "mcq":
    case "scenario": {
      const min = q.type === "mcq" ? 4 : 3;
      if (q.options.length < min || q.options.length > 4) errors.push(`${q.type} needs ${min === 4 ? "exactly 4" : "3–4"} options`);
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= q.options.length) errors.push("answer index out of range");
      if (q.options.some((o) => !o.explanation.trim())) errors.push("every option needs an explanation");
      break;
    }
    case "truefalse":
      if (typeof q.answer !== "boolean") errors.push("answer must be boolean");
      if (!q.explanation.trim()) errors.push("needs explanation");
      break;
    case "short":
      if (!q.reference.trim()) errors.push("needs reference answer");
      if (q.keyPoints.length < 1) errors.push("needs key points");
      break;
  }
  return errors;
}
