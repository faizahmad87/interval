"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { dayKey } from "@/lib/dates";
import { recordAnswer as applyAnswer } from "@/lib/mastery";
import { applyReview, firstSchedule, type ReviewOutcome } from "@/lib/srs";
import type { Backup } from "@/storage/backup";
import { IndexedDbRepository } from "@/storage/idb-repository";
import { JournaledRepository } from "@/storage/journaled-repository";
import { MemoryRepository } from "@/storage/memory-repository";
import type { ProgressRepository } from "@/storage/repository";
import {
  emptySnapshot,
  type AnswerRecord,
  type ProgressSnapshot,
  type QuizAttempt,
  type ReadingPosition,
  type UserPreferences,
} from "@/storage/schema";
import { applyPrefs, readPrefs, writePrefs } from "./prefs";

export interface ProgressApi {
  ready: boolean;
  storage: ProgressRepository["kind"] | null;
  error: string | null;
  data: ProgressSnapshot;
  prefs: UserPreferences;
  setPrefs(p: Partial<UserPreferences>): void;
  openLesson(lessonId: string): void;
  savePosition(lessonId: string, position: ReadingPosition): void;
  addTime(seconds: number, lessonId?: string): void;
  setCompleted(lessonId: string, completed: boolean): void;
  toggleBookmark(lessonId: string): void;
  recordAnswer(answer: AnswerRecord): void;
  saveAttempt(attempt: QuizAttempt): void;
  reviewLesson(lessonId: string, outcome: ReviewOutcome): void;
  importBackup(b: Backup): Promise<void>;
  resetAll(): Promise<void>;
}

const Ctx = createContext<ProgressApi | null>(null);

async function openRepository(): Promise<ProgressRepository> {
  try {
    if (typeof indexedDB === "undefined") throw new Error("no indexedDB");
    return new JournaledRepository(await IndexedDbRepository.open());
  } catch {
    return new MemoryRepository();
  }
}

export function ProgressProvider({ children }: { children: ReactNode }) {
  const repo = useRef<ProgressRepository | null>(null);
  const ref = useRef<ProgressSnapshot>(emptySnapshot());
  const [data, setData] = useState<ProgressSnapshot>(emptySnapshot);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [storage, setStorage] = useState<ProgressRepository["kind"] | null>(null);
  const [prefs, setPrefsState] = useState<UserPreferences>(() =>
    typeof window === "undefined" ? { theme: "system", readingFont: "sans", textSize: "m" } : readPrefs(),
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await openRepository();
      try {
        const snap = await r.load();
        if (cancelled) return;
        repo.current = r;
        ref.current = snap;
        setData(snap);
        setStorage(r.kind);
      } catch (e) {
        repo.current = new MemoryRepository();
        setStorage("memory");
        setError(`Couldn't load saved progress (${(e as Error).message}).`);
      }
      setReady(true);
      // Ask the browser not to evict our data under storage pressure (Safari/iOS especially).
      navigator.storage?.persist?.().catch(() => {});
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep "system" theme in sync with the OS.
  useEffect(() => {
    applyPrefs(prefs);
    if (prefs.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyPrefs(prefs);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [prefs]);

  /** Apply a pure update to the in-memory snapshot and persist the touched records. */
  const update = useCallback((fn: (s: ProgressSnapshot) => ProgressSnapshot, persist: (r: ProgressRepository, s: ProgressSnapshot) => Promise<unknown>) => {
    const next = fn(ref.current);
    if (next === ref.current) return;
    ref.current = next;
    setData(next);
    const r = repo.current;
    if (r) persist(r, next).catch((e: Error) => setError(`Couldn't save progress: ${e.message}`));
  }, []);

  const touchActivity = (s: ProgressSnapshot, delta: { seconds?: number; answers?: number }) => {
    const day = dayKey();
    const cur = s.activity[day] ?? { day, seconds: 0, answers: 0 };
    return {
      ...s.activity,
      [day]: { ...cur, seconds: cur.seconds + (delta.seconds ?? 0), answers: cur.answers + (delta.answers ?? 0) },
    };
  };

  const api = useMemo<Omit<ProgressApi, "ready" | "storage" | "error" | "data" | "prefs">>(
    () => ({
      setPrefs(p) {
        setPrefsState((prev) => {
          const next = { ...prev, ...p };
          writePrefs(next);
          return next;
        });
      },

      openLesson(lessonId) {
        const now = Date.now();
        update(
          (s) => {
            const cur = s.lessons[lessonId];
            return {
              ...s,
              lastLessonId: lessonId,
              lessons: {
                ...s.lessons,
                [lessonId]: cur
                  ? { ...cur, lastOpenedAt: now }
                  : { lessonId, status: "started", startedAt: now, lastOpenedAt: now, readingSeconds: 0 },
              },
            };
          },
          (r, s) => Promise.all([r.putLesson(s.lessons[lessonId]), r.setLastLesson(lessonId)]),
        );
      },

      savePosition(lessonId, position) {
        update(
          (s) => {
            const cur = s.lessons[lessonId];
            if (!cur) return s;
            if (cur.position?.sectionId === position.sectionId && Math.abs((cur.position?.offset ?? 0) - position.offset) < 40) return s;
            return { ...s, lessons: { ...s.lessons, [lessonId]: { ...cur, position } } };
          },
          (r, s) => r.putLesson(s.lessons[lessonId]),
        );
      },

      addTime(seconds, lessonId) {
        if (seconds <= 0) return;
        update(
          (s) => {
            const next = { ...s, activity: touchActivity(s, { seconds }) };
            const cur = lessonId ? s.lessons[lessonId] : undefined;
            if (lessonId && cur) next.lessons = { ...s.lessons, [lessonId]: { ...cur, readingSeconds: cur.readingSeconds + seconds } };
            return next;
          },
          (r, s) =>
            Promise.all([
              r.putActivity(s.activity[dayKey()]),
              lessonId && s.lessons[lessonId] ? r.putLesson(s.lessons[lessonId]) : null,
            ]),
        );
      },

      setCompleted(lessonId, completed) {
        const now = Date.now();
        update(
          (s) => {
            const cur = s.lessons[lessonId] ?? { lessonId, status: "started" as const, startedAt: now, lastOpenedAt: now, readingSeconds: 0 };
            const revisions = { ...s.revisions };
            if (completed && !revisions[lessonId]) revisions[lessonId] = firstSchedule(lessonId, now);
            if (!completed) delete revisions[lessonId];
            return {
              ...s,
              revisions,
              lessons: {
                ...s.lessons,
                [lessonId]: completed ? { ...cur, status: "completed", completedAt: now } : { ...cur, status: "started", completedAt: undefined },
              },
            };
          },
          (r, s) =>
            Promise.all([
              r.putLesson(s.lessons[lessonId]),
              s.revisions[lessonId] ? r.putRevision(s.revisions[lessonId]) : r.deleteRevision(lessonId),
            ]),
        );
      },

      toggleBookmark(lessonId) {
        let added = false;
        update(
          (s) => {
            const bookmarks = { ...s.bookmarks };
            if (bookmarks[lessonId]) delete bookmarks[lessonId];
            else {
              bookmarks[lessonId] = { lessonId, createdAt: Date.now() };
              added = true;
            }
            return { ...s, bookmarks };
          },
          (r, s) => (added ? r.putBookmark(s.bookmarks[lessonId]) : r.deleteBookmark(lessonId)),
        );
      },

      recordAnswer(a) {
        const now = Date.now();
        update(
          (s) => ({
            ...s,
            activity: touchActivity(s, { answers: 1 }),
            mastery: { ...s.mastery, [a.conceptId]: applyAnswer(s.mastery[a.conceptId], a.conceptId, a.lessonId, a.value, now) },
          }),
          (r, s) => Promise.all([r.putMastery(s.mastery[a.conceptId]), r.putActivity(s.activity[dayKey()])]),
        );
      },

      saveAttempt(attempt) {
        update(
          (s) => ({ ...s, attempts: [...s.attempts, attempt] }),
          (r) => r.putAttempt(attempt),
        );
      },

      reviewLesson(lessonId, outcome) {
        const now = Date.now();
        update(
          (s) => {
            const cur = s.revisions[lessonId] ?? firstSchedule(lessonId, now);
            return { ...s, revisions: { ...s.revisions, [lessonId]: applyReview(cur, outcome, now) } };
          },
          (r, s) => r.putRevision(s.revisions[lessonId]),
        );
      },

      async importBackup(b) {
        const r = repo.current;
        if (!r) throw new Error("Storage isn't ready yet.");
        await r.replaceAll(b.data);
        ref.current = b.data;
        setData(b.data);
        writePrefs(b.preferences);
        setPrefsState(b.preferences);
      },

      async resetAll() {
        const r = repo.current;
        if (!r) return;
        const empty = emptySnapshot();
        await r.replaceAll(empty);
        ref.current = empty;
        setData(empty);
      },
    }),
    [update],
  );

  const value = useMemo<ProgressApi>(
    () => ({ ...api, ready, storage, error, data, prefs }),
    [api, ready, storage, error, data, prefs],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProgress(): ProgressApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useProgress must be used inside <ProgressProvider>");
  return v;
}
