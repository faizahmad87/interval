"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown, Clock, RotateCcw } from "lucide-react";
import type { LessonMeta } from "@/content/catalog";
import type { Concept, Misconception, Question } from "@/content/types";
import { formatDuration } from "@/lib/dates";
import { useProgress } from "@/state/progress";
import { InlineMd } from "../inline-md";
import { useMermaid } from "../mermaid";
import { QuizRunner } from "../quiz/quiz-runner";
import { Button, cx } from "../ui";
import { useActiveTime } from "../use-active-time";

export interface RenderedLesson {
  meta: LessonMeta;
  concepts: Concept[];
  html: {
    intro: string;
    why: string;
    explanation: string;
    deepDives: { title: string; html: string }[];
    example: { title: string; html: string };
    scenario: { title: string; html: string };
  };
  misconceptions: Misconception[];
  questions: Question[];
  takeaways: string[];
  prev: LessonMeta | null;
  next: LessonMeta | null;
}

const SECTIONS = [
  { id: "idea", label: "The idea" },
  { id: "why", label: "Why it matters" },
  { id: "how", label: "How it works" },
  { id: "example", label: "Example" },
  { id: "scenario", label: "Scenario" },
  { id: "misconceptions", label: "Misconceptions" },
  { id: "check", label: "Knowledge check" },
  { id: "takeaways", label: "Takeaways" },
] as const;

const HEADER_OFFSET = 72;

function Html({ html, className }: { html: string; className?: string }) {
  return <div className={cx("prose-reader", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

function Section({ id, title, eyebrow, children }: { id: string; title: string; eyebrow?: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-[72px] border-t border-line pt-8 mt-10 first:mt-0 first:border-0 first:pt-0">
      {eyebrow && <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.07em] text-fg-3">{eyebrow}</div>}
      <h2 id={`${id}-h`} className="mb-4 text-[21px] font-semibold leading-snug tracking-[-0.015em]">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function LessonReader({ lesson }: { lesson: RenderedLesson }) {
  const { meta } = lesson;
  const p = useProgress();
  const { ready, data, openLesson, savePosition, setCompleted, toggleBookmark } = p;
  const progress = data.lessons[meta.id];
  const completed = progress?.status === "completed";
  const bookmarked = !!data.bookmarks[meta.id];
  const articleRef = useRef<HTMLElement>(null);
  const [scrollFrac, setScrollFrac] = useState(0);
  const [active, setActive] = useState<string>("idea");
  const [resumed, setResumed] = useState<string | null>(null);
  const opened = useRef(false);

  useActiveTime(meta.id);
  useMermaid(articleRef, [meta.id]);

  // Open + resume once storage is loaded.
  useEffect(() => {
    if (!ready || opened.current) return;
    opened.current = true;
    const pos = data.lessons[meta.id]?.position;
    const wasStarted = data.lessons[meta.id]?.status === "started";
    openLesson(meta.id);
    if (wasStarted && pos && !(pos.sectionId === "idea" && pos.offset < 200)) {
      const el = document.getElementById(pos.sectionId);
      if (el) {
        // Wait a frame so layout (fonts, code) settles.
        requestAnimationFrame(() => {
          window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET + pos.offset, behavior: "instant" as ScrollBehavior });
          setResumed(SECTIONS.find((s) => s.id === pos.sectionId)?.label ?? null);
        });
      }
    }
  }, [ready, data.lessons, meta.id, openLesson]);

  // Track scroll position: progress bar, active section, saved reading position.
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onScroll = useCallback(() => {
    const article = articleRef.current;
    if (!article) return;
    const rect = article.getBoundingClientRect();
    const total = rect.height - window.innerHeight + HEADER_OFFSET;
    setScrollFrac(total > 0 ? Math.min(1, Math.max(0, (HEADER_OFFSET - rect.top) / total)) : 1);
    let current: string = SECTIONS[0].id;
    let offset = 0;
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (!el) continue;
      const top = el.getBoundingClientRect().top - HEADER_OFFSET;
      // A section counts as "current" once its heading reaches the upper third of the screen.
      if (top <= window.innerHeight * 0.3) {
        current = s.id;
        offset = Math.max(0, Math.round(-top));
      }
    }
    setActive(current);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => savePosition(meta.id, { sectionId: current, offset }), 800);
  }, [meta.id, savePosition]);

  useEffect(() => {
    if (!ready) return;
    const handler = () => requestAnimationFrame(onScroll);
    window.addEventListener("scroll", handler, { passive: true });
    window.addEventListener("resize", handler);
    handler();
    return () => {
      window.removeEventListener("scroll", handler);
      window.removeEventListener("resize", handler);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [ready, onScroll]);

  useEffect(() => {
    if (!resumed) return;
    const t = setTimeout(() => setResumed(null), 6000);
    return () => clearTimeout(t);
  }, [resumed]);

  const items = lesson.questions.map((question) => ({ question, lessonId: meta.id }));

  return (
    <>
      {/* Reading progress */}
      <div className="fixed inset-x-0 top-14 z-20 h-[2px]" aria-hidden>
        <div className="h-full bg-accent/70 transition-[width] duration-150" style={{ width: `${scrollFrac * 100}%` }} />
      </div>

      {resumed && (
        <div className="fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6 animate-in" role="status">
          <div className="flex items-center gap-3 rounded-full border border-line bg-surface py-1.5 pl-4 pr-1.5 text-[14px] shadow-lg">
            <span className="text-fg-2">
              Resumed at <span className="font-medium text-fg">{resumed}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 0, behavior: "smooth" });
                setResumed(null);
              }}
              className="flex min-h-9 items-center gap-1 rounded-full px-3 font-medium text-accent-fg hover:bg-accent-soft"
            >
              <RotateCcw className="size-3.5" aria-hidden /> From the top
            </button>
          </div>
        </div>
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_200px] lg:gap-14">
        <article ref={articleRef} className="mx-auto w-full max-w-[680px] lg:mx-0">
          <nav aria-label="Breadcrumb" className="mb-3 flex min-w-0 items-center gap-1.5 text-[13px] text-fg-3">
            <Link href={`/explore/${meta.trackId}`} className="truncate hover:text-fg">
              {meta.trackTitle}
            </Link>
            <span aria-hidden>/</span>
            <span className="truncate">{meta.moduleTitle}</span>
          </nav>
          <h1 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.025em] sm:text-[34px]">{meta.title}</h1>
          <p className="mt-2 text-[16px] leading-snug text-fg-2 sm:text-[17px]">{meta.summary}</p>

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-fg-3">
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden />
              {meta.minutes} min read
            </span>
            <span className="capitalize">{meta.level}</span>
            {ready && progress && progress.readingSeconds >= 60 && <span>{formatDuration(progress.readingSeconds)} spent</span>}
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => toggleBookmark(meta.id)}
                aria-pressed={bookmarked}
                aria-label={bookmarked ? "Remove bookmark" : "Bookmark lesson"}
                className={cx("grid size-10 place-items-center rounded-lg transition-colors hover:bg-surface-2", bookmarked ? "text-accent" : "text-fg-3")}
              >
                <Bookmark className="size-[18px]" fill={bookmarked ? "currentColor" : "none"} aria-hidden />
              </button>
              {ready && completed && (
                <span className="flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[12px] font-medium text-success">
                  <Check className="size-3.5" strokeWidth={2.5} aria-hidden /> Completed
                </span>
              )}
            </div>
          </div>

          <div className="mt-8">
            <Section id="idea" title="The idea">
              <Html html={lesson.html.intro} />
              {lesson.concepts.length > 0 && (
                <dl className="mt-6 grid gap-px overflow-hidden rounded-xl border border-line bg-line">
                  {lesson.concepts.map((c) => (
                    <div key={c.id} className="bg-surface px-4 py-3">
                      <dt className="text-[14px] font-semibold">{c.name}</dt>
                      <dd className="mt-0.5 text-[14px] leading-snug text-fg-2">
                        <InlineMd text={c.summary} />
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </Section>

            <Section id="why" title="Why it matters">
              <Html html={lesson.html.why} />
            </Section>

            <Section id="how" title="How it works">
              <Html html={lesson.html.explanation} />
              {lesson.html.deepDives.length > 0 && (
                <div className="mt-8 space-y-2">
                  {lesson.html.deepDives.map((d) => (
                    <details key={d.title} className="group rounded-xl border border-line bg-surface open:bg-surface">
                      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
                        <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">
                          Go deeper
                        </span>
                        <span className="flex-1 text-[15px] font-medium">{d.title}</span>
                        <ChevronDown className="size-4 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
                      </summary>
                      <div className="border-t border-line px-4 pb-5 pt-4">
                        <Html html={d.html} />
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </Section>

            <Section id="example" eyebrow="Example" title={lesson.html.example.title}>
              <Html html={lesson.html.example.html} />
            </Section>

            <Section id="scenario" eyebrow="Real-world scenario" title={lesson.html.scenario.title}>
              <Html html={lesson.html.scenario.html} />
            </Section>

            <Section id="misconceptions" title="Common misconceptions">
              <ul className="space-y-3">
                {lesson.misconceptions.map((m, i) => (
                  <li key={i} className="rounded-xl border border-line bg-surface p-4 text-[15px] leading-relaxed">
                    <p className="text-fg-2">
                      <span className="mr-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-danger">Myth</span>
                      <InlineMd text={m.myth} />
                    </p>
                    <p className="mt-2">
                      <span className="mr-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-success">Reality</span>
                      <InlineMd text={m.reality} />
                    </p>
                  </li>
                ))}
              </ul>
            </Section>

            <Section id="check" title="Check your understanding">
              <QuizRunner
                items={items}
                kind="lesson"
                lessonId={meta.id}
                renderResultsFooter={() =>
                  ready && !completed ? (
                    <Button variant="primary" onClick={() => setCompleted(meta.id, true)}>
                      <Check className="size-4" aria-hidden /> Mark lesson complete
                    </Button>
                  ) : null
                }
              />
            </Section>

            <Section id="takeaways" title="Key takeaways">
              <ul className="space-y-2.5">
                {lesson.takeaways.map((t, i) => (
                  <li key={i} className="flex gap-3 text-[16px] leading-relaxed">
                    <span className="mt-[3px] grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-fg">
                      {i + 1}
                    </span>
                    <span>
                      <InlineMd text={t} />
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          <footer className="mt-10 rounded-2xl border border-line bg-surface p-4 sm:p-5">
            {ready && completed ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-[15px]">
                  <span className="grid size-6 place-items-center rounded-full bg-success text-white dark:text-[#111112]">
                    <Check className="size-3.5" strokeWidth={3} />
                  </span>
                  Completed — first revision is scheduled for tomorrow.
                </p>
                <button type="button" onClick={() => setCompleted(meta.id, false)} className="min-h-10 text-[14px] text-fg-3 hover:text-fg">
                  Mark as not complete
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[15px] text-fg-2">Finished reading? Completing a lesson adds it to your revision schedule.</p>
                <Button variant="primary" onClick={() => setCompleted(meta.id, true)} disabled={!ready} className="w-full sm:w-auto">
                  <Check className="size-4" aria-hidden /> Mark complete
                </Button>
              </div>
            )}
          </footer>

          <nav aria-label="Lesson navigation" className="mt-4 grid gap-2 sm:grid-cols-2">
            {lesson.prev ? (
              <Link href={`/lesson/${lesson.prev.id}`} className="group rounded-xl border border-line p-4 transition-colors hover:bg-surface-2">
                <div className="flex items-center gap-1 text-[12px] text-fg-3">
                  <ArrowLeft className="size-3.5" aria-hidden /> Previous
                </div>
                <div className="mt-1 text-[15px] font-medium leading-snug">{lesson.prev.title}</div>
              </Link>
            ) : (
              <div className="hidden sm:block" />
            )}
            {lesson.next && (
              <Link href={`/lesson/${lesson.next.id}`} className="group rounded-xl border border-line p-4 text-right transition-colors hover:bg-surface-2">
                <div className="flex items-center justify-end gap-1 text-[12px] text-fg-3">
                  Next <ArrowRight className="size-3.5" aria-hidden />
                </div>
                <div className="mt-1 text-[15px] font-medium leading-snug">{lesson.next.title}</div>
              </Link>
            )}
          </nav>
        </article>

        <aside className="hidden lg:block" aria-label="On this page">
          <div className="sticky top-24">
            <div className="mb-3 text-[12px] font-semibold uppercase tracking-[0.07em] text-fg-3">On this page</div>
            <ul className="space-y-0.5 border-l border-line">
              {SECTIONS.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    aria-current={active === s.id ? "location" : undefined}
                    className={cx(
                      "-ml-px block border-l py-1 pl-3 text-[13px] transition-colors",
                      active === s.id ? "border-fg font-medium text-fg" : "border-transparent text-fg-3 hover:text-fg-2",
                    )}
                  >
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </>
  );
}
