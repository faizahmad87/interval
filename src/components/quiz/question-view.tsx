"use client";

import { useState } from "react";
import { Check, ChevronDown, Lightbulb, X } from "lucide-react";
import type { ChoiceOption, Question } from "@/content/types";
import type { AnswerValue } from "@/storage/schema";
import { InlineMd } from "../inline-md";
import { Button, cx } from "../ui";

export interface QuestionResult {
  value: AnswerValue;
  response?: number | boolean | string;
}

const TYPE_LABEL: Record<Question["type"], string> = {
  mcq: "Multiple choice",
  truefalse: "True or false",
  scenario: "Scenario",
  short: "In your own words",
};

/**
 * One question, fully self-contained: collects the answer, reveals feedback,
 * then reports the result once via `onAnswered`.
 */
export function QuestionView({ question, onAnswered }: { question: Question; onAnswered: (r: QuestionResult) => void }) {
  return (
    <div className="animate-in" key={question.id}>
      <div className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">{TYPE_LABEL[question.type]}</div>
      {question.type === "scenario" ? (
        <div className="mb-4 rounded-xl border border-line bg-surface-2 p-4 text-[16px] leading-relaxed">
          <InlineMd text={question.prompt} />
        </div>
      ) : (
        <p className="mb-4 text-[17px] font-medium leading-snug">
          <InlineMd text={question.prompt} />
        </p>
      )}
      {question.type === "mcq" && <Choice options={question.options} answer={question.answer} onAnswered={onAnswered} />}
      {question.type === "scenario" && <Scenario options={question.options} answer={question.answer} onAnswered={onAnswered} />}
      {question.type === "truefalse" && <TrueFalse answer={question.answer} explanation={question.explanation} onAnswered={onAnswered} />}
      {question.type === "short" && <ShortAnswer reference={question.reference} keyPoints={question.keyPoints} onAnswered={onAnswered} />}
    </div>
  );
}

function Feedback({ correct, children }: { correct: boolean; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className={cx(
        "mt-3 rounded-xl border px-4 py-3 text-[15px] leading-relaxed animate-in",
        correct ? "border-success/30 bg-success-soft" : "border-danger/30 bg-danger-soft",
      )}
    >
      <div className={cx("mb-1 flex items-center gap-1.5 font-semibold", correct ? "text-success" : "text-danger")}>
        {correct ? <Check className="size-4" strokeWidth={2.5} /> : <X className="size-4" strokeWidth={2.5} />}
        {correct ? "Correct" : "Not quite"}
      </div>
      <div className="text-fg">{children}</div>
    </div>
  );
}

function Choice({ options, answer, onAnswered }: { options: ChoiceOption[]; answer: number; onAnswered: (r: QuestionResult) => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const done = picked !== null;
  const pick = (i: number) => {
    if (done) return;
    setPicked(i);
    onAnswered({ value: i === answer ? 1 : 0, response: i });
  };
  const others = options.map((o, i) => ({ o, i })).filter(({ i }) => i !== picked && i !== answer);
  return (
    <div>
      <div className="space-y-2" role="group" aria-label="Options">
        {options.map((o, i) => {
          const isAnswer = i === answer;
          const isPicked = i === picked;
          return (
            <button
              key={i}
              type="button"
              onClick={() => pick(i)}
              disabled={done}
              aria-pressed={isPicked}
              className={cx(
                "flex w-full items-start gap-3 rounded-xl border px-4 py-3 text-left text-[15px] leading-snug transition-colors",
                !done && "border-line bg-surface hover:border-line-strong hover:bg-surface-2",
                done && isAnswer && "border-success/50 bg-success-soft",
                done && isPicked && !isAnswer && "border-danger/50 bg-danger-soft",
                done && !isAnswer && !isPicked && "border-line bg-surface opacity-60",
              )}
            >
              <span
                className={cx(
                  "mt-px grid size-6 shrink-0 place-items-center rounded-full border text-[12px] font-semibold",
                  done && isAnswer ? "border-success bg-success text-white dark:text-[#111112]" : done && isPicked ? "border-danger bg-danger text-white dark:text-[#111112]" : "border-line-strong text-fg-2",
                )}
                aria-hidden
              >
                {done && isAnswer ? <Check className="size-3.5" strokeWidth={3} /> : done && isPicked ? <X className="size-3.5" strokeWidth={3} /> : String.fromCharCode(65 + i)}
              </span>
              <span className="min-w-0 pt-0.5">
                <InlineMd text={o.text} />
              </span>
            </button>
          );
        })}
      </div>
      {done && (
        <>
          <Feedback correct={picked === answer}>
            {picked !== answer ? (
              <>
                <p className="mb-2">
                  <span className="font-medium">Your answer ({String.fromCharCode(65 + picked)}):</span> <InlineMd text={options[picked].explanation} />
                </p>
                <p>
                  <span className="font-medium">The answer is {String.fromCharCode(65 + answer)}:</span> <InlineMd text={options[answer].explanation} />
                </p>
              </>
            ) : (
              <p>
                <InlineMd text={options[answer].explanation} />
              </p>
            )}
          </Feedback>
          {others.length > 0 && (
            <div className="mt-2">
              <button
                type="button"
                onClick={() => setShowAll((s) => !s)}
                aria-expanded={showAll}
                className="flex min-h-10 items-center gap-1 text-[14px] font-medium text-fg-2 hover:text-fg"
              >
                <ChevronDown className={cx("size-4 transition-transform", showAll && "rotate-180")} />
                Why not the others
              </button>
              {showAll && (
                <ul className="mt-1 space-y-2 text-[14px] leading-relaxed text-fg-2 animate-in">
                  {others.map(({ o, i }) => (
                    <li key={i} className="rounded-lg bg-surface-2 px-3 py-2">
                      <span className="font-semibold text-fg">{String.fromCharCode(65 + i)}.</span> <InlineMd text={o.explanation} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Scenario(props: { options: ChoiceOption[]; answer: number; onAnswered: (r: QuestionResult) => void }) {
  const [revealed, setRevealed] = useState(false);
  if (!revealed)
    return (
      <div className="rounded-xl border border-dashed border-line-strong p-4">
        <p className="flex items-start gap-2 text-[15px] text-fg-2">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-warn" aria-hidden />
          Take a moment. What would you do, and why? Decide before you look at the options.
        </p>
        <Button className="mt-3 w-full sm:w-auto" onClick={() => setRevealed(true)}>
          I have an answer — show options
        </Button>
      </div>
    );
  return <Choice {...props} />;
}

function TrueFalse({ answer, explanation, onAnswered }: { answer: boolean; explanation: string; onAnswered: (r: QuestionResult) => void }) {
  const [picked, setPicked] = useState<boolean | null>(null);
  const pick = (v: boolean) => {
    if (picked !== null) return;
    setPicked(v);
    onAnswered({ value: v === answer ? 1 : 0, response: v });
  };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {[true, false].map((v) => {
          const done = picked !== null;
          return (
            <button
              key={String(v)}
              type="button"
              disabled={done}
              aria-pressed={picked === v}
              onClick={() => pick(v)}
              className={cx(
                "min-h-12 rounded-xl border text-[15px] font-medium transition-colors",
                !done && "border-line bg-surface hover:border-line-strong hover:bg-surface-2",
                done && v === answer && "border-success/50 bg-success-soft text-success",
                done && picked === v && v !== answer && "border-danger/50 bg-danger-soft text-danger",
                done && v !== answer && picked !== v && "border-line opacity-60",
              )}
            >
              {v ? "True" : "False"}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <Feedback correct={picked === answer}>
          <InlineMd text={explanation} />
        </Feedback>
      )}
    </div>
  );
}

function ShortAnswer({ reference, keyPoints, onAnswered }: { reference: string; keyPoints: string[]; onAnswered: (r: QuestionResult) => void }) {
  const [text, setText] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [rated, setRated] = useState<AnswerValue | null>(null);
  const rate = (v: AnswerValue) => {
    if (rated !== null) return;
    setRated(v);
    onAnswered({ value: v, response: text.trim() || undefined });
  };
  return (
    <div>
      <label className="sr-only" htmlFor="short-answer">
        Your answer
      </label>
      <textarea
        id="short-answer"
        value={text}
        onChange={(e) => setText(e.target.value)}
        readOnly={revealed}
        rows={4}
        placeholder="Write a couple of sentences… (optional — thinking it through counts too)"
        className="w-full resize-y rounded-xl border border-line bg-surface px-4 py-3 text-[16px] leading-relaxed placeholder:text-fg-3 focus:border-accent focus:outline-none read-only:bg-surface-2"
      />
      {!revealed ? (
        <Button className="mt-2 w-full sm:w-auto" onClick={() => setRevealed(true)}>
          Reveal reference answer
        </Button>
      ) : (
        <div className="mt-3 animate-in">
          <div className="rounded-xl border border-line bg-surface-2 px-4 py-3 text-[15px] leading-relaxed">
            <div className="mb-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">Reference</div>
            <p>
              <InlineMd text={reference} />
            </p>
            <div className="mb-1 mt-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-3">A good answer mentions</div>
            <ul className="space-y-1">
              {keyPoints.map((k, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-[9px] size-1 shrink-0 rounded-full bg-fg-3" aria-hidden />
                  <span>
                    <InlineMd text={k} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <p className="mb-2 mt-4 text-[14px] font-medium text-fg-2">How did your answer compare?</p>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Rate your answer">
            {(
              [
                [1, "Got it"],
                [0.5, "Partly"],
                [0, "Missed it"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                type="button"
                disabled={rated !== null}
                aria-pressed={rated === v}
                onClick={() => rate(v)}
                className={cx(
                  "min-h-11 rounded-xl border text-[14px] font-medium transition-colors",
                  rated === null && "border-line bg-surface hover:bg-surface-2",
                  rated === v && "border-accent bg-accent-soft text-accent-fg",
                  rated !== null && rated !== v && "border-line opacity-50",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
