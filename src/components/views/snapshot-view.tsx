"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowRight, Shuffle } from "lucide-react";
import type { Concept, Question } from "@/content/types";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { nextLesson } from "@/state/selectors";
import { InlineMd } from "../inline-md";
import { useMermaid } from "../mermaid";
import { QuestionView } from "../quiz/question-view";
import { Button, LinkButton, Skeleton } from "../ui";
import { useActiveTime } from "../use-active-time";

export interface SnapshotData {
  lessonId: string;
  introHtml: string;
  concepts: Concept[];
  takeaways: string[];
  question: Question | null;
}

/**
 * "2-minute concept": the intro of one lesson, its core concepts, takeaways
 * and a single check question. First pick is the recommended next lesson;
 * "Another" picks a random unfinished one.
 */
export function SnapshotView({ snapshots }: { snapshots: Record<string, SnapshotData> }) {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const [pick, setPick] = useState<string | null>(null);
  useActiveTime();

  if (!ready) return <Skeleton className="mx-auto h-80 max-w-2xl" />;

  const first = nextLesson(catalog, data)?.id ?? catalog.order[0];
  const id = pick ?? first;
  const another = () => {
    const pool = catalog.order.filter((l) => l !== id && data.lessons[l]?.status !== "completed");
    const from = pool.length ? pool : catalog.order.filter((l) => l !== id);
    setPick(from[Math.floor(Math.random() * from.length)]);
    window.scrollTo({ top: 0 });
  };
  return <Card key={id} snap={snapshots[id]} onAnother={another} />;
}

function Card({ snap, onAnother }: { snap: SnapshotData; onAnother: () => void }) {
  const catalog = useCatalog();
  const { recordAnswer } = useProgress();
  const meta = catalog.lessons[snap.lessonId];
  const ref = useRef<HTMLDivElement>(null);
  useMermaid(ref, [snap.lessonId]);

  return (
    <article className="mx-auto max-w-2xl animate-in" ref={ref}>
      <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.07em] text-accent-fg">2-minute concept</div>
      <div className="text-[13px] text-fg-3">{meta.trackTitle}</div>
      <h1 className="mt-0.5 text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[30px]">{meta.title}</h1>

      <div className="prose-reader mt-5" dangerouslySetInnerHTML={{ __html: snap.introHtml }} />

      <h2 className="mb-2 mt-8 text-[13px] font-semibold uppercase tracking-[0.06em] text-fg-3">Remember</h2>
      <ul className="space-y-2">
        {snap.takeaways.slice(0, 3).map((t, i) => (
          <li key={i} className="flex gap-2.5 text-[16px] leading-relaxed">
            <span className="mt-[11px] size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
            <span>
              <InlineMd text={t} />
            </span>
          </li>
        ))}
      </ul>

      {snap.question && (
        <section className="mt-8 rounded-2xl border border-line bg-surface p-4 sm:p-5" aria-label="Quick check">
          <QuestionView
            question={snap.question}
            onAnswered={(r) => recordAnswer({ questionId: snap.question!.id, lessonId: snap.lessonId, conceptId: snap.question!.conceptId, value: r.value, response: r.response })}
          />
        </section>
      )}

      <div className="mt-8 grid gap-2 sm:flex">
        <LinkButton href={`/lesson/${snap.lessonId}`} variant="primary">
          Read the full lesson · {meta.minutes} min <ArrowRight className="size-4" aria-hidden />
        </LinkButton>
        <Button onClick={onAnother}>
          <Shuffle className="size-4" aria-hidden /> Another concept
        </Button>
      </div>
      <p className="mt-6 text-[13px] text-fg-3">
        From <Link href={`/explore/${meta.trackId}`} className="underline underline-offset-2 hover:text-fg">{meta.trackTitle}</Link> · {meta.moduleTitle}
      </p>
    </article>
  );
}
