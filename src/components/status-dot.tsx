import { Check } from "lucide-react";
import type { LessonState } from "@/state/selectors";

/** Compact lesson status marker: empty ring, half ring, or check. */
export function StatusDot({ state }: { state: LessonState }) {
  if (state === "completed")
    return (
      <span className="grid size-5 shrink-0 place-items-center rounded-full bg-success text-white dark:text-[#111112]" aria-label="Completed">
        <Check className="size-3" strokeWidth={3} />
      </span>
    );
  if (state === "started")
    return (
      <span className="relative size-5 shrink-0 rounded-full border-[1.5px] border-accent" aria-label="In progress">
        <span className="absolute inset-[3px] rounded-full bg-[conic-gradient(var(--accent)_0_50%,transparent_50%_100%)]" />
      </span>
    );
  return <span className="size-5 shrink-0 rounded-full border-[1.5px] border-line-strong" aria-label="Not started" />;
}
