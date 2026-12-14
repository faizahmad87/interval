/**
 * Pure derivations from (catalog, progress). Kept out of components so the
 * "what should I do next" logic is testable and consistent across screens.
 */
import type { Catalog, LessonMeta } from "@/content/catalog";
import { masteryLevel, recentAccuracy, type ConceptMastery } from "@/lib/mastery";
import { isDue, type RevisionSchedule } from "@/lib/srs";
import type { LessonProgress, ProgressSnapshot } from "@/storage/schema";

export type LessonState = "new" | "started" | "completed";

export function lessonState(data: ProgressSnapshot, lessonId: string): LessonState {
  return data.lessons[lessonId]?.status ?? "new";
}

/** The lesson to resume: last opened if unfinished, else the most recently opened unfinished one. */
export function continueLesson(catalog: Catalog, data: ProgressSnapshot): { meta: LessonMeta; progress: LessonProgress } | null {
  const valid = (p?: LessonProgress) => p && p.status === "started" && catalog.lessons[p.lessonId];
  const last = data.lastLessonId ? data.lessons[data.lastLessonId] : undefined;
  if (valid(last)) return { meta: catalog.lessons[last!.lessonId], progress: last! };
  const started = Object.values(data.lessons)
    .filter(valid)
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0];
  return started ? { meta: catalog.lessons[started.lessonId], progress: started } : null;
}

/**
 * Next lesson to learn: the next unstarted lesson in the track you were most
 * recently active in, falling back to the first unstarted lesson overall.
 */
export function nextLesson(catalog: Catalog, data: ProgressSnapshot, opts: { maxMinutes?: number; exclude?: string } = {}): LessonMeta | null {
  const fits = (id: string) =>
    !data.lessons[id] && id !== opts.exclude && (opts.maxMinutes === undefined || catalog.lessons[id].minutes <= opts.maxMinutes);
  const recent = Object.values(data.lessons).sort((a, b) => b.lastOpenedAt - a.lastOpenedAt)[0];
  const trackId = recent && catalog.lessons[recent.lessonId]?.trackId;
  if (trackId) {
    const track = catalog.tracks.find((t) => t.id === trackId);
    const id = track?.lessonIds.find(fits);
    if (id) return catalog.lessons[id];
  }
  const id = catalog.order.find(fits);
  return id ? catalog.lessons[id] : null;
}

export interface DueItem {
  meta: LessonMeta;
  schedule: RevisionSchedule;
}

export function dueRevisions(catalog: Catalog, data: ProgressSnapshot, now: number): DueItem[] {
  return Object.values(data.revisions)
    .filter((r) => isDue(r, now) && catalog.lessons[r.lessonId])
    .sort((a, b) => a.dueAt - b.dueAt)
    .map((schedule) => ({ meta: catalog.lessons[schedule.lessonId], schedule }));
}

export function upcomingRevisions(catalog: Catalog, data: ProgressSnapshot, now: number): DueItem[] {
  return Object.values(data.revisions)
    .filter((r) => !isDue(r, now) && catalog.lessons[r.lessonId])
    .sort((a, b) => a.dueAt - b.dueAt)
    .map((schedule) => ({ meta: catalog.lessons[schedule.lessonId], schedule }));
}

export interface TrackProgress {
  total: number;
  completed: number;
  started: number;
}

export function trackProgress(catalog: Catalog, data: ProgressSnapshot, trackId: string): TrackProgress {
  const ids = catalog.tracks.find((t) => t.id === trackId)?.lessonIds ?? [];
  let completed = 0;
  let started = 0;
  for (const id of ids) {
    const s = lessonState(data, id);
    if (s === "completed") completed++;
    else if (s === "started") started++;
  }
  return { total: ids.length, completed, started };
}

export interface WeakConcept {
  conceptId: string;
  name: string;
  lesson: LessonMeta;
  mastery: ConceptMastery;
  accuracy: number;
}

export function weakConcepts(catalog: Catalog, data: ProgressSnapshot): WeakConcept[] {
  const out: WeakConcept[] = [];
  for (const m of Object.values(data.mastery)) {
    if (masteryLevel(m) !== "shaky") continue;
    const lesson = catalog.lessons[m.lessonId];
    const concept = lesson?.concepts.find((c) => c.id === m.conceptId);
    if (lesson && concept) out.push({ conceptId: m.conceptId, name: concept.name, lesson, mastery: m, accuracy: recentAccuracy(m) });
  }
  return out.sort((a, b) => a.accuracy - b.accuracy);
}

export function summaryStats(catalog: Catalog, data: ProgressSnapshot) {
  const lessons = Object.values(data.lessons).filter((l) => catalog.lessons[l.lessonId]);
  const completed = lessons.filter((l) => l.status === "completed").length;
  const tracksInProgress = catalog.tracks.filter((t) => {
    const p = trackProgress(catalog, data, t.id);
    return p.completed + p.started > 0 && p.completed < p.total;
  }).length;
  const conceptsTested = Object.keys(data.mastery).length;
  return { completed, started: lessons.length - completed, tracksInProgress, conceptsTested };
}
