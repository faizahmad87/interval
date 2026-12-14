/**
 * Lightweight, serializable views of the curriculum for client components.
 * Server components build these and pass them down as props, so full lesson
 * bodies never ship in client bundles.
 */
import type { Level, Question, TrackIcon } from "./types";
import { allLessons, tracks } from "./curriculum";

export interface LessonMeta {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  level: Level;
  trackId: string;
  trackTitle: string;
  moduleId: string;
  moduleTitle: string;
  order: number;
  concepts: { id: string; name: string }[];
  questionCount: number;
}

export interface TrackMeta {
  id: string;
  title: string;
  description: string;
  icon: TrackIcon;
  lessonIds: string[];
  modules: { id: string; title: string; description?: string; lessonIds: string[]; planned: string[] }[];
}

export interface Catalog {
  tracks: TrackMeta[];
  lessons: Record<string, LessonMeta>;
  /** All lesson ids in curriculum order. */
  order: string[];
}

let cached: Catalog | undefined;

export function getCatalog(): Catalog {
  if (cached) return cached;
  const lessons: Record<string, LessonMeta> = {};
  for (const { lesson, track, module, order } of allLessons) {
    lessons[lesson.id] = {
      id: lesson.id,
      title: lesson.title,
      summary: lesson.summary,
      minutes: lesson.minutes,
      level: lesson.level,
      trackId: track.id,
      trackTitle: track.title,
      moduleId: module.id,
      moduleTitle: module.title,
      order,
      concepts: lesson.concepts.map((c) => ({ id: c.id, name: c.name })),
      questionCount: lesson.questions.length,
    };
  }
  cached = {
    lessons,
    order: allLessons.map((l) => l.lesson.id),
    tracks: tracks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      icon: t.icon,
      lessonIds: t.modules.flatMap((m) => m.lessons.map((l) => l.id)),
      modules: t.modules.map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        lessonIds: m.lessons.map((l) => l.id),
        planned: m.planned ?? [],
      })),
    })),
  };
  return cached;
}

/** Question bank keyed by lesson, for quiz and review screens. */
export function getQuestionBank(): Record<string, Question[]> {
  return Object.fromEntries(allLessons.map(({ lesson }) => [lesson.id, lesson.questions]));
}

/** Takeaways keyed by lesson — used as recall prompts during review. */
export function getTakeaways(): Record<string, string[]> {
  return Object.fromEntries(allLessons.map(({ lesson }) => [lesson.id, lesson.takeaways]));
}
