"use client";

import Link from "next/link";
import { formatDuration, relativeDay } from "@/lib/dates";
import { MASTERY_LABEL, masteryLevel, recentAccuracy, type MasteryLevel } from "@/lib/mastery";
import { currentStreak, lastNDays, totalSeconds } from "@/lib/stats";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { dueRevisions, trackProgress, weakConcepts } from "@/state/selectors";
import { LessonRow } from "../lesson-row";
import { TrackIcon } from "../track-icon";
import { EmptyState, LinkButton, List, PageHeader, ProgressBar, SectionHeading, Skeleton, cx } from "../ui";
import { useNow } from "../use-now";

const LEVEL_STYLE: Record<MasteryLevel, string> = {
  solid: "bg-success",
  learning: "bg-accent",
  shaky: "bg-danger",
  new: "bg-surface-3",
};

export function ProgressView() {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const now = useNow();
  if (!ready || !now)
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24" />
        <Skeleton className="h-48" />
      </div>
    );

  const lessons = Object.values(data.lessons).filter((l) => catalog.lessons[l.lessonId]);
  const completed = lessons.filter((l) => l.status === "completed");
  const inProgress = lessons.filter((l) => l.status === "started").sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  const due = dueRevisions(catalog, data, now);
  const weak = weakConcepts(catalog, data);
  const answers = data.attempts.flatMap((a) => a.answers);
  const answerCount = Object.values(data.activity).reduce((s, a) => s + a.answers, 0);
  const accuracy = answers.length ? answers.reduce((s, a) => s + a.value, 0) / answers.length : 0;
  const days = lastNDays(data.activity, 14, now);
  const maxSecs = Math.max(60, ...days.map((d) => d.seconds));
  const bookmarks = Object.values(data.bookmarks).sort((a, b) => b.createdAt - a.createdAt).filter((b) => catalog.lessons[b.lessonId]);

  const allConcepts = Object.values(catalog.lessons).flatMap((l) => l.concepts.map((c) => c.id));
  const levelCounts = allConcepts.reduce<Record<MasteryLevel, number>>(
    (acc, id) => ({ ...acc, [masteryLevel(data.mastery[id])]: acc[masteryLevel(data.mastery[id])] + 1 }),
    { solid: 0, learning: 0, shaky: 0, new: 0 },
  );

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Progress" subtitle="What you've learned, what's in flight, and what needs another look." />

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4">
        {[
          ["Lessons completed", `${completed.length}`, `of ${catalog.order.length}`],
          ["Time learning", formatDuration(totalSeconds(data.activity)), ""],
          ["Current streak", `${currentStreak(data.activity, now)}`, "days"],
          ["Answer accuracy", answers.length ? `${Math.round(accuracy * 100)}%` : "—", answerCount ? `${answerCount} answers` : ""],
        ].map(([label, value, sub]) => (
          <div key={label} className="bg-surface px-4 py-3">
            <dt className="text-[12px] text-fg-3">{label}</dt>
            <dd className="mt-0.5 text-[18px] font-semibold tabular-nums">
              {value} {sub && <span className="text-[13px] font-normal text-fg-3">{sub}</span>}
            </dd>
          </div>
        ))}
      </dl>

      <section className="mt-8" aria-labelledby="activity-h">
        <SectionHeading id="activity-h">Last 14 days</SectionHeading>
        <div className="rounded-xl border border-line bg-surface px-4 pb-3 pt-4">
          <div className="flex h-20 items-end gap-1" role="img" aria-label="Minutes learned per day over the last 14 days">
            {days.map((d) => (
              <div key={d.day} className="flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${formatDuration(d.seconds)}`}>
                <div
                  className={cx("w-full rounded-sm", d.seconds > 0 ? "bg-accent/80" : "bg-surface-3")}
                  style={{ height: d.seconds > 0 ? `${Math.max(8, (d.seconds / maxSecs) * 100)}%` : "3px" }}
                />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-fg-3">
            <span>2 weeks ago</span>
            <span>Today</span>
          </div>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="revise-h">
        <SectionHeading id="revise-h">Needs revision</SectionHeading>
        {due.length ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-[15px]">
              <span className="font-semibold">{due.length}</span> {due.length === 1 ? "lesson is" : "lessons are"} due today.
            </p>
            <LinkButton href="/review" variant="primary" className="min-h-9 px-3 text-[14px]">Review</LinkButton>
          </div>
        ) : (
          <p className="text-[15px] text-fg-2">Nothing due. {Object.keys(data.revisions).length} {Object.keys(data.revisions).length === 1 ? "lesson is" : "lessons are"} on your revision schedule.</p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="weak-h">
        <SectionHeading id="weak-h">Weak spots</SectionHeading>
        {weak.length ? (
          <List>
            {weak.slice(0, 8).map((w) => (
              <Link key={w.conceptId} href={`/lesson/${w.lesson.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">{w.name}</div>
                  <div className="truncate text-[13px] text-fg-3">{w.lesson.title}</div>
                </div>
                <span className="shrink-0 text-[13px] tabular-nums text-danger">
                  {Math.round(recentAccuracy(w.mastery) * 100)}% of last {w.mastery.recent.length}
                </span>
              </Link>
            ))}
          </List>
        ) : (
          <p className="text-[15px] text-fg-2">
            {Object.keys(data.mastery).length ? "No weak concepts — every concept you've been tested on is holding up." : "Answer some questions and concepts you keep missing will show up here."}
          </p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="mastery-h">
        <SectionHeading id="mastery-h">Concepts</SectionHeading>
        <div className="rounded-xl border border-line bg-surface p-4">
          <div className="flex h-2 overflow-hidden rounded-full bg-surface-3" aria-hidden>
            {(["solid", "learning", "shaky"] as const).map((l) => (
              <div key={l} className={LEVEL_STYLE[l]} style={{ width: `${(levelCounts[l] / Math.max(1, allConcepts.length)) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-y-1.5 text-[13px] sm:grid-cols-4">
            {(["solid", "learning", "shaky", "new"] as const).map((l) => (
              <li key={l} className="flex items-center gap-2 text-fg-2">
                <span className={cx("size-2 rounded-full", LEVEL_STYLE[l])} aria-hidden />
                {MASTERY_LABEL[l]} <span className="tabular-nums text-fg">{levelCounts[l]}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] leading-snug text-fg-3">
            Based only on your answers: <em>solid</em> means at least 3 answers and ≥80% of your recent ones correct.
          </p>
        </div>
      </section>

      <section className="mt-8" aria-labelledby="tracks-h">
        <SectionHeading id="tracks-h">By track</SectionHeading>
        <List>
          {catalog.tracks.map((t) => {
            const p = trackProgress(catalog, data, t.id);
            return (
              <Link key={t.id} href={`/explore/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-2">
                <TrackIcon name={t.icon} className="size-4 shrink-0 text-fg-3" />
                <span className="min-w-0 flex-1 truncate text-[15px]">{t.title}</span>
                <ProgressBar value={p.total ? p.completed / p.total : 0} className="w-16 sm:w-28" label={`${t.title} progress`} />
                <span className="w-10 shrink-0 text-right text-[13px] tabular-nums text-fg-3">
                  {p.completed}/{p.total}
                </span>
              </Link>
            );
          })}
        </List>
      </section>

      <section className="mt-8" aria-labelledby="inprogress-h">
        <SectionHeading id="inprogress-h">In progress</SectionHeading>
        {inProgress.length ? (
          <List>
            {inProgress.map((l) => (
              <LessonRow key={l.lessonId} meta={catalog.lessons[l.lessonId]} showTrack />
            ))}
          </List>
        ) : (
          <p className="text-[15px] text-fg-2">No lessons in progress.</p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="bookmarks-h">
        <SectionHeading id="bookmarks-h">Bookmarks</SectionHeading>
        {bookmarks.length ? (
          <List>
            {bookmarks.map((b) => (
              <LessonRow key={b.lessonId} meta={catalog.lessons[b.lessonId]} showTrack />
            ))}
          </List>
        ) : (
          <p className="text-[15px] text-fg-2">Bookmark a lesson from its header to keep it here.</p>
        )}
      </section>

      <section className="mt-8" aria-labelledby="completed-h">
        <SectionHeading id="completed-h">Completed</SectionHeading>
        {completed.length ? (
          <List>
            {completed
              .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0))
              .map((l) => (
                <LessonRow
                  key={l.lessonId}
                  meta={catalog.lessons[l.lessonId]}
                  showTrack
                  trailing={
                    data.revisions[l.lessonId] && (
                      <span className="hidden shrink-0 text-[12px] text-fg-3 sm:inline">review {relativeDay(data.revisions[l.lessonId].dueAt, now)}</span>
                    )
                  }
                />
              ))}
          </List>
        ) : (
          <EmptyState title="Nothing completed yet">Finish a lesson and mark it complete to see it here.</EmptyState>
        )}
      </section>

      {data.attempts.length > 0 && (
        <section className="mt-8" aria-labelledby="attempts-h">
          <SectionHeading id="attempts-h">Recent quizzes</SectionHeading>
          <List>
            {[...data.attempts]
              .sort((a, b) => b.finishedAt - a.finishedAt)
              .slice(0, 6)
              .map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[14px]">
                  <span className="min-w-0 truncate">
                    {a.lessonId && catalog.lessons[a.lessonId] ? catalog.lessons[a.lessonId].title : "Quick quiz"}
                    <span className="text-fg-3"> · {a.kind === "review" ? "review" : a.kind === "quick" ? "quick quiz" : "lesson check"}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-fg-2">
                    {a.score}/{a.total} · {relativeDay(a.finishedAt, now)}
                  </span>
                </div>
              ))}
          </List>
        </section>
      )}
    </div>
  );
}
