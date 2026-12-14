import type { SearchDoc } from "@/lib/search";
import { allLessons } from "./curriculum";

const stripMd = (md: string) =>
  md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[`*_#>|[\]()-]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();

const headingsOf = (md: string) => [...md.matchAll(/^#{2,4}\s+(.+)$/gm)].map((m) => m[1].replace(/[`*]/g, ""));

export function buildSearchDocs(): SearchDoc[] {
  return allLessons.map(({ lesson, track, module }) => ({
    lessonId: lesson.id,
    title: lesson.title,
    summary: lesson.summary,
    trackTitle: track.title,
    moduleTitle: module.title,
    concepts: lesson.concepts.map((c) => c.name),
    tags: lesson.tags,
    headings: [...headingsOf(lesson.explanation), ...(lesson.deepDives ?? []).map((d) => d.title)],
    body: stripMd([lesson.intro, lesson.why, lesson.explanation].join(" ")).slice(0, 4000),
  }));
}
