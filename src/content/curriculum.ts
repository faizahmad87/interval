import type { LearningTrack, Lesson, Module } from "./types";
import csFundamentals from "./tracks/cs-fundamentals";
import operatingSystems from "./tracks/operating-systems";
import databases from "./tracks/databases";
import networking from "./tracks/networking";
import distributedSystems from "./tracks/distributed-systems";
import systemDesign from "./tracks/system-design";
import softwareEngineering from "./tracks/software-engineering";
import aiEngineering from "./tracks/ai-engineering";

/** Tracks in display order. Add a track by creating its folder and listing it here. */
export const tracks: LearningTrack[] = [
  csFundamentals,
  operatingSystems,
  databases,
  networking,
  distributedSystems,
  systemDesign,
  softwareEngineering,
  aiEngineering,
];

export interface LessonLocation {
  lesson: Lesson;
  track: LearningTrack;
  module: Module;
  /** Position in the whole curriculum (reading order). */
  order: number;
}

const index = new Map<string, LessonLocation>();
let order = 0;
for (const track of tracks)
  for (const mod of track.modules)
    for (const lesson of mod.lessons) index.set(lesson.id, { lesson, track, module: mod, order: order++ });

export const allLessons: LessonLocation[] = [...index.values()];

export function getLesson(id: string): LessonLocation | undefined {
  return index.get(id);
}

export function getTrack(id: string): LearningTrack | undefined {
  return tracks.find((t) => t.id === id);
}
