"use client";

import { useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import type { Question } from "@/content/types";
import { useProgress } from "@/state/progress";
import type { AnswerRecord, AttemptKind, QuizAttempt } from "@/storage/schema";
import { InlineMd } from "../inline-md";
import { Button, ProgressBar } from "../ui";
import { QuestionView, type QuestionResult } from "./question-view";

export interface QuizItem {
  question: Question;
  lessonId: string;
}

export interface QuizSummary {
  score: number;
  total: number;
  answers: AnswerRecord[];
}

/**
 * Runs a sequence of questions one at a time, records each answer to concept
 * mastery immediately, and saves a QuizAttempt when finished.
 */
export function QuizRunner({
  items,
  kind,
  lessonId,
  onFinished,
  renderResultsFooter,
  showResults = true,
  finishLabel = "See results",
}: {
  items: QuizItem[];
  kind: AttemptKind;
  lessonId?: string;
  onFinished?: (s: QuizSummary) => void;
  renderResultsFooter?: (s: QuizSummary, retry: () => void) => React.ReactNode;
  showResults?: boolean;
  finishLabel?: string;
}) {
  const { recordAnswer, saveAttempt } = useProgress();
  const [round, setRound] = useState(0);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [summary, setSummary] = useState<QuizSummary | null>(null);
  const [startedAt, setStartedAt] = useState(0);

  const current = items[index];
  const answered = answers.length > index;

  const onAnswered = (r: QuestionResult) => {
    if (!startedAt) setStartedAt(Date.now());
    const rec: AnswerRecord = {
      questionId: current.question.id,
      lessonId: current.lessonId,
      conceptId: current.question.conceptId,
      value: r.value,
      response: r.response,
    };
    recordAnswer(rec);
    setAnswers((a) => [...a, rec]);
  };

  const next = () => {
    if (index + 1 < items.length) {
      setIndex(index + 1);
      return;
    }
    const score = answers.reduce((s, a) => s + a.value, 0);
    const s: QuizSummary = { score, total: answers.length, answers };
    const attempt: QuizAttempt = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      kind,
      lessonId,
      startedAt: startedAt || Date.now(),
      finishedAt: Date.now(),
      answers,
      score,
      total: answers.length,
    };
    saveAttempt(attempt);
    setSummary(s);
    onFinished?.(s);
  };

  const retry = () => {
    setRound((r) => r + 1);
    setIndex(0);
    setAnswers([]);
    setSummary(null);
    setStartedAt(0);
  };

  if (items.length === 0) return null;

  if (summary && showResults) {
    return <QuizResults summary={summary} items={items} onRetry={retry} footer={renderResultsFooter?.(summary, retry)} />;
  }
  if (summary) return renderResultsFooter?.(summary, retry) ?? null;

  return (
    <div>
      <div className="mb-4 flex items-center gap-3">
        <ProgressBar value={(index + (answered ? 1 : 0)) / items.length} className="flex-1" label="Quiz progress" />
        <span className="text-[13px] tabular-nums text-fg-3">
          {index + 1} / {items.length}
        </span>
      </div>
      <QuestionView key={`${round}-${current.question.id}`} question={current.question} onAnswered={onAnswered} />
      {answered && (
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={next} className="w-full sm:w-auto">
            {index + 1 < items.length ? "Next question" : finishLabel}
            <ArrowRight className="size-4" aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}

const fmtScore = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function QuizResults({ summary, items, onRetry, footer }: { summary: QuizSummary; items: QuizItem[]; onRetry: () => void; footer?: React.ReactNode }) {
  const missed = summary.answers
    .map((a, i) => ({ a, q: items[i]?.question }))
    .filter(({ a, q }) => q && a.value < 1);
  const perfect = missed.length === 0;
  return (
    <div className="animate-in">
      <div className="flex items-baseline gap-3">
        <div className="text-[34px] font-semibold tabular-nums tracking-tight">
          {fmtScore(summary.score)}
          <span className="text-fg-3">/{summary.total}</span>
        </div>
        <p className="text-[15px] text-fg-2">{perfect ? "All correct. Nicely done." : `${missed.length} to look at again.`}</p>
      </div>
      {!perfect && (
        <ul className="mt-4 space-y-3">
          {missed.map(({ a, q }) => (
            <li key={q!.id} className="rounded-xl border border-line bg-surface p-4">
              <p className="text-[15px] font-medium leading-snug">
                <InlineMd text={q!.prompt} />
              </p>
              <MissedExplanation q={q!} response={a.response} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button onClick={onRetry}>
          <RotateCcw className="size-4" aria-hidden />
          Retry
        </Button>
        {footer}
      </div>
    </div>
  );
}

function MissedExplanation({ q, response }: { q: Question; response?: AnswerRecord["response"] }) {
  const line = "mt-2 text-[14px] leading-relaxed text-fg-2";
  switch (q.type) {
    case "mcq":
    case "scenario":
      return (
        <>
          {typeof response === "number" && response !== q.answer && (
            <p className={line}>
              <span className="font-medium text-danger">You chose:</span> <InlineMd text={q.options[response].text} /> — <InlineMd text={q.options[response].explanation} />
            </p>
          )}
          <p className={line}>
            <span className="font-medium text-success">Answer:</span> <InlineMd text={q.options[q.answer].text} /> — <InlineMd text={q.options[q.answer].explanation} />
          </p>
        </>
      );
    case "truefalse":
      return (
        <p className={line}>
          <span className="font-medium text-success">{q.answer ? "True" : "False"}.</span> <InlineMd text={q.explanation} />
        </p>
      );
    case "short":
      return (
        <p className={line}>
          <span className="font-medium text-success">Reference:</span> <InlineMd text={q.reference} />
        </p>
      );
  }
}
