"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, Eye } from "lucide-react";
import type { Question } from "@/content/types";
import { relativeDay } from "@/lib/dates";
import { pickReviewQuestions } from "@/lib/quiz-select";
import { previewInterval, suggestOutcome, type ReviewOutcome } from "@/lib/srs";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { dueRevisions, upcomingRevisions, type DueItem } from "@/state/selectors";
import { InlineMd } from "../inline-md";
import { LessonRow } from "../lesson-row";
import { QuizRunner, type QuizSummary } from "../quiz/quiz-runner";
import { Button, EmptyState, LinkButton, List, PageHeader, ProgressBar, SectionHeading, Skeleton, cx } from "../ui";
import { useActiveTime } from "../use-active-time";
import { useNow } from "../use-now";

interface Props {
  bank: Record<string, Question[]>;
  takeaways: Record<string, string[]>;
}

export function ReviewView({ bank, takeaways }: Props) {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const now = useNow();
  const [session, setSession] = useState<DueItem[] | null>(null);
  const [done, setDone] = useState<{ title: string; outcome: ReviewOutcome; days: number }[]>([]);
  useActiveTime();

  if (!ready || !now)
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-40" />
      </div>
    );

  if (session) {
    const idx = done.length;
    if (idx >= session.length) return <SessionSummary done={done} onExit={() => { setSession(null); setDone([]); }} />;
    const item = session[idx];
    return (
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center gap-3">
          <button type="button" onClick={() => { setSession(null); setDone([]); }} className="min-h-10 text-[14px] text-fg-3 hover:text-fg">
            End session
          </button>
          <ProgressBar value={idx / session.length} className="flex-1" label="Review progress" />
          <span className="text-[13px] tabular-nums text-fg-3">
            {idx + 1} / {session.length}
          </span>
        </div>
        <ReviewCard
          key={item.meta.id}
          item={item}
          questions={pickReviewQuestions(bank[item.meta.id] ?? [], data, 3)}
          takeaways={takeaways[item.meta.id] ?? []}
          onDone={(outcome, days) => setDone((d) => [...d, { title: item.meta.title, outcome, days }])}
        />
      </div>
    );
  }

  const due = dueRevisions(catalog, data, now);
  const upcoming = upcomingRevisions(catalog, data, now);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Review"
        subtitle={due.length ? `${due.length} ${due.length === 1 ? "lesson is" : "lessons are"} due for revision.` : "You're all caught up."}
      />
      {due.length > 0 ? (
        <>
          <Button variant="primary" className="mb-6 w-full sm:w-auto" onClick={() => setSession(due)}>
            Start review · ~{Math.max(1, Math.round(due.length * 1.5))} min <ArrowRight className="size-4" aria-hidden />
          </Button>
          <SectionHeading>Due now</SectionHeading>
          <List>
            {due.map((d) => (
              <LessonRow key={d.meta.id} meta={d.meta} showTrack />
            ))}
          </List>
        </>
      ) : (
        <EmptyState title={upcoming.length ? "Nothing due right now" : "No revisions scheduled yet"}>
          {upcoming.length ? (
            <>Your next revision is {relativeDay(upcoming[0].schedule.dueAt, now)}. Want practice now? Try a <Link className="text-accent-fg underline underline-offset-2" href="/quiz">quick quiz</Link>.</>
          ) : (
            <>Complete a lesson and it comes back for revision after 1, 3, 7, 14 and 30 days.</>
          )}
        </EmptyState>
      )}

      {upcoming.length > 0 && (
        <section className="mt-8">
          <SectionHeading>Coming up</SectionHeading>
          <List>
            {upcoming.slice(0, 12).map((u) => (
              <LessonRow
                key={u.meta.id}
                meta={u.meta}
                showTrack
                trailing={<span className="shrink-0 text-[13px] text-fg-3">{relativeDay(u.schedule.dueAt, now)}</span>}
              />
            ))}
          </List>
        </section>
      )}
    </div>
  );
}

const OUTCOMES: { id: ReviewOutcome; label: string; hint: string }[] = [
  { id: "again", label: "Forgot", hint: "See it again soon" },
  { id: "hard", label: "Hard", hint: "Shorter gap" },
  { id: "good", label: "Got it", hint: "Longer gap" },
];

function ReviewCard({
  item,
  questions,
  takeaways,
  onDone,
}: {
  item: DueItem;
  questions: Question[];
  takeaways: string[];
  onDone: (o: ReviewOutcome, days: number) => void;
}) {
  const { reviewLesson } = useProgress();
  const [step, setStep] = useState<"recall" | "quiz" | "rate">("recall");
  const [showTakeaways, setShowTakeaways] = useState(false);
  const [summary, setSummary] = useState<QuizSummary | null>(null);
  const suggested = summary ? suggestOutcome(summary.score, summary.total) : "good";

  const rate = (o: ReviewOutcome) => {
    const days = previewInterval(item.schedule, o);
    reviewLesson(item.meta.id, o);
    onDone(o, days);
  };

  return (
    <div className="animate-in">
      <div className="text-[13px] text-fg-3">{item.meta.trackTitle}</div>
      <h1 className="mt-0.5 text-[24px] font-semibold leading-tight tracking-[-0.02em]">{item.meta.title}</h1>

      {step === "recall" && (
        <div className="mt-5">
          <p className="text-[16px] leading-relaxed text-fg-2">
            Before looking: what are the key ideas of this lesson? Try to recall two or three in your head.
          </p>
          {showTakeaways ? (
            <ul className="mt-4 space-y-2 rounded-xl border border-line bg-surface p-4 animate-in">
              {takeaways.map((t, i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed">
                  <Check className="mt-1 size-4 shrink-0 text-success" aria-hidden />
                  <span>
                    <InlineMd text={t} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Button className="mt-4" onClick={() => setShowTakeaways(true)}>
              <Eye className="size-4" aria-hidden /> Show key takeaways
            </Button>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            {questions.length > 0 ? (
              <Button variant="primary" className="w-full sm:w-auto" onClick={() => setStep("quiz")}>
                Test yourself · {questions.length} {questions.length === 1 ? "question" : "questions"} <ArrowRight className="size-4" aria-hidden />
              </Button>
            ) : (
              <Button variant="primary" onClick={() => setStep("rate")}>Rate recall</Button>
            )}
            <LinkButton variant="ghost" href={`/lesson/${item.meta.id}`}>
              Reread lesson
            </LinkButton>
          </div>
        </div>
      )}

      {step === "quiz" && (
        <div className="mt-6">
          <QuizRunner
            items={questions.map((question) => ({ question, lessonId: item.meta.id }))}
            kind="review"
            lessonId={item.meta.id}
            showResults={false}
            finishLabel="Finish"
            onFinished={(s) => {
              setSummary(s);
              setStep("rate");
            }}
          />
        </div>
      )}

      {step === "rate" && (
        <div className="mt-6 animate-in">
          {summary && (
            <p className="mb-4 text-[15px] text-fg-2">
              You scored <span className="font-semibold text-fg">{summary.score}/{summary.total}</span>. How well did you really know it?
            </p>
          )}
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Rate your recall">
            {OUTCOMES.map((o) => {
              const days = previewInterval(item.schedule, o.id);
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => rate(o.id)}
                  className={cx(
                    "flex min-h-[72px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors",
                    o.id === suggested ? "border-accent bg-accent-soft" : "border-line bg-surface hover:bg-surface-2",
                  )}
                >
                  <span className="text-[15px] font-semibold">{o.label}</span>
                  <span className="mt-0.5 text-[12px] text-fg-3">
                    in {days} {days === 1 ? "day" : "days"}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-center text-[12px] text-fg-3">Suggested from your answers — choose what feels honest.</p>
        </div>
      )}
    </div>
  );
}

function SessionSummary({ done, onExit }: { done: { title: string; outcome: ReviewOutcome; days: number }[]; onExit: () => void }) {
  return (
    <div className="mx-auto max-w-2xl animate-in">
      <PageHeader title="Review complete" subtitle={`${done.length} ${done.length === 1 ? "lesson" : "lessons"} revised.`} />
      <List>
        {done.map((d) => (
          <div key={d.title} className="flex items-center justify-between gap-3 px-4 py-3 text-[15px]">
            <span className="min-w-0 truncate">{d.title}</span>
            <span className="shrink-0 text-[13px] text-fg-3">
              {OUTCOMES.find((o) => o.id === d.outcome)?.label} · next in {d.days}d
            </span>
          </div>
        ))}
      </List>
      <div className="mt-5 flex gap-2">
        <LinkButton href="/" variant="primary">Back to Today</LinkButton>
        <Button variant="ghost" onClick={onExit}>Done</Button>
      </div>
    </div>
  );
}
