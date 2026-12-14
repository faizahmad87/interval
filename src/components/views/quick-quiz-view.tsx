"use client";

import { useState } from "react";
import { Shuffle } from "lucide-react";
import type { Question } from "@/content/types";
import { pickQuickQuiz, type PickedQuestion } from "@/lib/quiz-select";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { QuizRunner } from "../quiz/quiz-runner";
import { Button, LinkButton, PageHeader, Skeleton } from "../ui";
import { useActiveTime } from "../use-active-time";

export function QuickQuizView({ bank }: { bank: Record<string, Question[]> }) {
  const { ready } = useProgress();
  const [round, setRound] = useState(0);
  useActiveTime();
  if (!ready) return <Skeleton className="mx-auto h-64 max-w-2xl" />;
  return <QuizSession key={round} bank={bank} onNew={() => setRound((r) => r + 1)} />;
}

/** One quiz round; questions are picked once, when the round mounts. */
function QuizSession({ bank, onNew }: { bank: Record<string, Question[]>; onNew: () => void }) {
  const catalog = useCatalog();
  const { data } = useProgress();
  const [items] = useState<PickedQuestion[]>(() => pickQuickQuiz(bank, data, 5));
  const touched = Object.keys(data.lessons).length >= 2;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Quick quiz"
        subtitle={touched ? "Five questions from lessons you've read, weighted towards what you've missed." : "Five questions from across the curriculum. Read a couple of lessons to make it personal."}
      />
      <QuizRunner
        items={items}
        kind="quick"
        renderResultsFooter={() => (
          <>
            <Button variant="primary" onClick={onNew}>
              <Shuffle className="size-4" aria-hidden /> New quiz
            </Button>
            <LinkButton variant="ghost" href="/">Done</LinkButton>
          </>
        )}
      />
      <p className="mt-8 text-[13px] text-fg-3">
        Questions from: {[...new Set(items.map((c) => catalog.lessons[c.lessonId]?.title))].filter(Boolean).join(" · ")}
      </p>
    </div>
  );
}
