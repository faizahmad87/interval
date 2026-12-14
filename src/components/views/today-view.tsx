"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Flame, Repeat2, Timer, Zap, HelpCircle, Bookmark } from "lucide-react";
import { formatDuration, relativeDay } from "@/lib/dates";
import { currentStreak, totalSeconds } from "@/lib/stats";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { continueLesson, dueRevisions, nextLesson, summaryStats, upcomingRevisions } from "@/state/selectors";
import { LessonRow } from "../lesson-row";
import { LinkButton, List, SectionHeading, Skeleton, cx } from "../ui";
import { useNow } from "../use-now";

const SECTION_LABEL: Record<string, string> = {
  idea: "The idea",
  why: "Why it matters",
  how: "How it works",
  example: "Example",
  scenario: "Scenario",
  misconceptions: "Misconceptions",
  check: "Knowledge check",
  takeaways: "Takeaways",
};

export function TodayView() {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const now = useNow();

  if (!ready || !now) {
    return (
      <div className="mx-auto max-w-2xl space-y-6" aria-busy>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-36" />
        <Skeleton className="h-28" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  const cont = continueLesson(catalog, data);
  const next = nextLesson(catalog, data);
  const short = nextLesson(catalog, data, { maxMinutes: 6 });
  const due = dueRevisions(catalog, data, now);
  const upcoming = upcomingRevisions(catalog, data, now);
  const stats = summaryStats(catalog, data);
  const streak = currentStreak(data.activity, now);
  const time = totalSeconds(data.activity);
  const isFresh = Object.keys(data.lessons).length === 0;
  const lastBookmark = Object.values(data.bookmarks).sort((a, b) => b.createdAt - a.createdAt)[0];

  const date = new Date(now).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-[13px] font-medium text-fg-3">{date}</p>
      <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.02em] sm:text-[28px]">
        {isFresh ? "Welcome to Interval" : due.length > 0 ? "A few minutes well spent" : "Pick up where you left off"}
      </h1>
      {isFresh && (
        <p className="mt-2 text-[15px] leading-relaxed text-fg-2">
          Short, focused lessons on the fundamentals — made for the few minutes while your build runs. Start with one below; your
          place is saved automatically.
        </p>
      )}

      {/* Continue / start */}
      <section className="mt-6" aria-labelledby="continue-h">
        <SectionHeading id="continue-h">{cont ? "Continue learning" : "Up next"}</SectionHeading>
        {cont ? (
          <HeroCard
            href={`/lesson/${cont.meta.id}`}
            eyebrow={`${cont.meta.trackTitle} · ${cont.meta.moduleTitle}`}
            title={cont.meta.title}
            meta={[
              `${cont.meta.minutes} min`,
              cont.progress.position && cont.progress.position.sectionId !== "idea"
                ? `At “${SECTION_LABEL[cont.progress.position.sectionId] ?? "…"}”`
                : "Started",
              cont.progress.readingSeconds >= 60 ? `${formatDuration(cont.progress.readingSeconds)} spent` : null,
            ]}
            cta="Continue"
          />
        ) : next ? (
          <HeroCard
            href={`/lesson/${next.id}`}
            eyebrow={`${next.trackTitle} · ${next.moduleTitle}`}
            title={next.title}
            summary={next.summary}
            meta={[`${next.minutes} min`, next.level]}
            cta={isFresh ? "Start reading" : "Start"}
          />
        ) : (
          <p className="text-[15px] text-fg-2">You&apos;ve opened every lesson. Use Review and Quick quiz to keep it fresh.</p>
        )}
      </section>

      {/* Quick learning */}
      <section className="mt-8" aria-labelledby="quick-h">
        <SectionHeading id="quick-h">Got a few minutes?</SectionHeading>
        <div className="grid grid-cols-2 gap-2">
          <QuickTile href="/snapshot" icon={Zap} title="2-minute concept" detail="One idea, in brief" />
          <QuickTile
            href={short ? `/lesson/${short.id}` : "/explore"}
            icon={Timer}
            title="5-minute lesson"
            detail={short ? short.title : "Browse lessons"}
          />
          <QuickTile href="/quiz" icon={HelpCircle} title="Quick quiz" detail="5 questions" />
          {cont || !lastBookmark ? (
            <QuickTile
              href={cont ? `/lesson/${cont.meta.id}` : next ? `/lesson/${next.id}` : "/explore"}
              icon={BookOpen}
              title="Continue reading"
              detail={cont ? cont.meta.title : "Start your first lesson"}
            />
          ) : (
            <QuickTile href={`/lesson/${lastBookmark.lessonId}`} icon={Bookmark} title="Bookmarked" detail={catalog.lessons[lastBookmark.lessonId]?.title ?? ""} />
          )}
        </div>
      </section>

      {/* Revision */}
      <section className="mt-8" aria-labelledby="review-h">
        <SectionHeading
          id="review-h"
          action={
            due.length > 0 ? (
              <Link href="/review" className="text-[13px] font-medium text-accent-fg hover:underline">
                Review all
              </Link>
            ) : undefined
          }
        >
          Daily revision
        </SectionHeading>
        {due.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="flex items-center gap-2 text-[15px]">
                <Repeat2 className="size-4 text-accent" aria-hidden />
                <span>
                  <span className="font-semibold">{due.length}</span> {due.length === 1 ? "lesson" : "lessons"} due · about{" "}
                  {Math.max(1, Math.round(due.length * 1.5))} min
                </span>
              </p>
              <LinkButton href="/review" variant="primary" className="min-h-9 px-3 text-[14px]">
                Start
              </LinkButton>
            </div>
            <div className="divide-y divide-line">
              {due.slice(0, 3).map((d) => (
                <LessonRow key={d.meta.id} meta={d.meta} showTrack />
              ))}
            </div>
          </div>
        ) : (
          <p className="rounded-xl border border-line bg-surface px-4 py-3.5 text-[15px] text-fg-2">
            {upcoming.length > 0
              ? `Nothing due right now. Next revision ${relativeDay(upcoming[0].schedule.dueAt, now)}: ${upcoming[0].meta.title}.`
              : "Nothing to revise yet. Complete a lesson and it will come back for revision tomorrow, then after 3, 7, 14 and 30 days."}
          </p>
        )}
      </section>

      {/* Overview */}
      <section className="mt-8" aria-labelledby="overview-h">
        <SectionHeading
          id="overview-h"
          action={
            <Link href="/progress" className="text-[13px] font-medium text-accent-fg hover:underline">
              Details
            </Link>
          }
        >
          Overview
        </SectionHeading>
        <dl className="grid grid-cols-2 divide-line overflow-hidden rounded-xl border border-line bg-surface sm:grid-cols-4 sm:divide-x [&>div:nth-child(-n+2)]:border-b [&>div:nth-child(-n+2)]:border-line sm:[&>div:nth-child(-n+2)]:border-b-0 [&>div:nth-child(odd)]:border-r [&>div:nth-child(odd)]:border-line sm:[&>div:nth-child(odd)]:border-r-0">
          <Stat label="Completed" value={`${stats.completed}`} sub={`of ${catalog.order.length}`} />
          <Stat label="Time learning" value={formatDuration(time)} />
          <Stat label="Streak" value={`${streak}`} sub={streak === 1 ? "day" : "days"} icon={streak > 0} />
          <Stat label="Tracks active" value={`${stats.tracksInProgress}`} sub={`of ${catalog.tracks.length}`} />
        </dl>
      </section>

      {next && cont && (
        <section className="mt-8" aria-labelledby="next-h">
          <SectionHeading id="next-h">Up next</SectionHeading>
          <List>
            <LessonRow meta={next} showTrack />
          </List>
        </section>
      )}
    </div>
  );
}

function HeroCard({
  href,
  eyebrow,
  title,
  summary,
  meta,
  cta,
}: {
  href: string;
  eyebrow: string;
  title: string;
  summary?: string;
  meta: (string | null)[];
  cta: string;
}) {
  return (
    <Link href={href} className="group block rounded-2xl border border-line bg-surface p-5 shadow-[var(--shadow)] transition-colors hover:border-line-strong">
      <div className="truncate text-[13px] text-fg-3">{eyebrow}</div>
      <div className="mt-1 text-[20px] font-semibold leading-snug tracking-[-0.015em]">{title}</div>
      {summary && <p className="mt-1.5 text-[15px] leading-snug text-fg-2">{summary}</p>}
      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[13px] text-fg-3 [&>span:nth-child(2)]:first-letter:uppercase">
          {meta.filter(Boolean).map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
        <span className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 text-[14px] font-medium text-white transition-colors group-hover:bg-accent-hover dark:text-[#111112]">
          {cta} <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>
    </Link>
  );
}

function QuickTile({ href, icon: Icon, title, detail }: { href: string; icon: typeof Zap; title: string; detail: string }) {
  return (
    <Link href={href} className="group flex min-h-[76px] flex-col justify-between rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-line-strong hover:bg-surface-2">
      <div className="flex items-center gap-2 text-[14px] font-semibold">
        <Icon className="size-4 shrink-0 text-accent" aria-hidden />
        {title}
      </div>
      <div className="mt-1 truncate text-[13px] text-fg-3">{detail}</div>
    </Link>
  );
}

function Stat({ label, value, sub, icon }: { label: string; value: string; sub?: string; icon?: boolean }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-[12px] text-fg-3">{label}</dt>
      <dd className={cx("mt-0.5 flex items-baseline gap-1 text-[18px] font-semibold tabular-nums")}>
        {icon && <Flame className="size-4 self-center text-warn" aria-hidden />}
        {value}
        {sub && <span className="text-[13px] font-normal text-fg-3">{sub}</span>}
      </dd>
    </div>
  );
}
