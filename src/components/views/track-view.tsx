"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { trackProgress } from "@/state/selectors";
import { LessonRow } from "../lesson-row";
import { TrackIcon } from "../track-icon";
import { List, ProgressBar } from "../ui";

export function TrackView({ trackId }: { trackId: string }) {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const track = catalog.tracks.find((t) => t.id === trackId)!;
  const p = trackProgress(catalog, data, trackId);
  const minutes = track.lessonIds.reduce((s, id) => s + catalog.lessons[id].minutes, 0);

  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/explore" className="-ml-1 mb-4 inline-flex min-h-9 items-center gap-1 rounded-md px-1 text-[14px] text-fg-3 hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> All tracks
      </Link>
      <header className="mb-8">
        <span className="mb-3 grid size-10 place-items-center rounded-xl border border-line bg-surface text-fg-2">
          <TrackIcon name={track.icon} className="size-5" />
        </span>
        <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] sm:text-[28px]">{track.title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-fg-2">{track.description}</p>
        <div className="mt-4 flex items-center gap-3 text-[13px] text-fg-3">
          <span>
            {track.lessonIds.length} lessons · ~{minutes} min
          </span>
          <ProgressBar value={ready && p.total ? p.completed / p.total : 0} className="max-w-40 flex-1" label="Track progress" />
          {ready && (
            <span className="tabular-nums">
              {p.completed}/{p.total}
            </span>
          )}
        </div>
      </header>

      <div className="space-y-8">
        {track.modules.map((m, i) => (
          <section key={m.id} aria-labelledby={`${m.id}-h`}>
            <div className="mb-2.5">
              <div className="text-[12px] font-semibold uppercase tracking-[0.07em] text-fg-3">Module {i + 1}</div>
              <h2 id={`${m.id}-h`} className="text-[17px] font-semibold">
                {m.title}
              </h2>
              {m.description && <p className="mt-0.5 text-[14px] text-fg-2">{m.description}</p>}
            </div>
            {m.lessonIds.length > 0 && (
              <List>
                {m.lessonIds.map((id) => (
                  <LessonRow key={id} meta={catalog.lessons[id]} />
                ))}
              </List>
            )}
            {m.planned.length > 0 && (
              <div className="mt-2 px-1">
                <p className="text-[13px] text-fg-3">
                  <span className="font-medium">Coming later:</span> {m.planned.join(" · ")}
                </p>
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
