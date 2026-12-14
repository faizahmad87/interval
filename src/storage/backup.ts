import { DEFAULT_PREFS, emptySnapshot, type ProgressSnapshot, type UserPreferences } from "./schema";

export const BACKUP_FORMAT = "interval-backup";
export const BACKUP_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  preferences: UserPreferences;
  data: ProgressSnapshot;
}

export function createBackup(data: ProgressSnapshot, preferences: UserPreferences, now = new Date()): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), preferences, data };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Parse and validate a backup file. Throws a readable Error when invalid. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  if (!isObj(raw) || raw.format !== BACKUP_FORMAT) throw new Error("This doesn't look like an Interval backup file.");
  if (typeof raw.version !== "number" || raw.version > BACKUP_VERSION)
    throw new Error("This backup was made by a newer version of Interval.");
  const d = raw.data;
  if (!isObj(d)) throw new Error("Backup is missing its data section.");
  const base = emptySnapshot();
  const rec = (k: keyof ProgressSnapshot) => {
    const v = d[k];
    if (v === undefined) return {};
    if (!isObj(v)) throw new Error(`Backup field "${k}" is malformed.`);
    return v;
  };
  if (d.attempts !== undefined && !Array.isArray(d.attempts)) throw new Error(`Backup field "attempts" is malformed.`);
  const data: ProgressSnapshot = {
    ...base,
    lessons: rec("lessons") as ProgressSnapshot["lessons"],
    attempts: (d.attempts as ProgressSnapshot["attempts"]) ?? [],
    mastery: rec("mastery") as ProgressSnapshot["mastery"],
    revisions: rec("revisions") as ProgressSnapshot["revisions"],
    bookmarks: rec("bookmarks") as ProgressSnapshot["bookmarks"],
    activity: rec("activity") as ProgressSnapshot["activity"],
    lastLessonId: typeof d.lastLessonId === "string" ? d.lastLessonId : undefined,
  };
  const p = isObj(raw.preferences) ? raw.preferences : {};
  const preferences: UserPreferences = {
    theme: p.theme === "light" || p.theme === "dark" || p.theme === "system" ? p.theme : DEFAULT_PREFS.theme,
    readingFont: p.readingFont === "serif" ? "serif" : "sans",
    textSize: p.textSize === "s" || p.textSize === "l" ? p.textSize : "m",
  };
  return { format: BACKUP_FORMAT, version: raw.version, exportedAt: String(raw.exportedAt ?? ""), preferences, data };
}

export function summarizeBackup(b: Backup) {
  const lessons = Object.values(b.data.lessons);
  return {
    completed: lessons.filter((l) => l.status === "completed").length,
    started: lessons.length,
    attempts: b.data.attempts.length,
    exportedAt: b.exportedAt,
  };
}
