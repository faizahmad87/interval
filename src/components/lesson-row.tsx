"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { LessonMeta } from "@/content/catalog";
import { useProgress } from "@/state/progress";
import { lessonState } from "@/state/selectors";
import { StatusDot } from "./status-dot";
import type { ReactNode } from "react";

export function LessonRow({ meta, showTrack, trailing }: { meta: LessonMeta; showTrack?: boolean; trailing?: ReactNode }) {
  const { data, ready } = useProgress();
  const state = ready ? lessonState(data, meta.id) : "new";
  return (
    <Link href={`/lesson/${meta.id}`} className="group flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
      <StatusDot state={state} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium leading-snug">{meta.title}</div>
        <div className="mt-0.5 truncate text-[13px] text-fg-3">
          {showTrack ? `${meta.trackTitle} · ` : ""}
          {meta.minutes} min
        </div>
      </div>
      {trailing}
      <ChevronRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
