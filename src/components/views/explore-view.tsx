"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { trackProgress } from "@/state/selectors";
import { TrackIcon } from "../track-icon";
import { PageHeader, ProgressBar } from "../ui";

export function ExploreView() {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const total = catalog.order.length;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Explore" subtitle={`${catalog.tracks.length} tracks · ${total} lessons, each readable in a few minutes`} />
      <ul className="grid gap-2 sm:grid-cols-2">
        {catalog.tracks.map((t) => {
          const p = trackProgress(catalog, data, t.id);
          const planned = t.modules.reduce((n, m) => n + m.planned.length, 0);
          return (
            <li key={t.id}>
              <Link
                href={`/explore/${t.id}`}
                className="group flex h-full flex-col rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong hover:bg-surface-2"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line bg-bg text-fg-2">
                    <TrackIcon name={t.icon} className="size-[18px]" />
                  </span>
                  <h2 className="min-w-0 flex-1 text-[16px] font-semibold leading-snug">{t.title}</h2>
                  <ChevronRight className="size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </div>
                <p className="mt-2.5 line-clamp-2 text-[14px] leading-snug text-fg-2">{t.description}</p>
                <div className="mt-auto pt-3">
                  <div className="mb-1.5 flex justify-between text-[12px] text-fg-3">
                    <span>
                      {t.lessonIds.length} lessons{planned ? ` · ${planned} planned` : ""}
                    </span>
                    {ready && p.completed + p.started > 0 && (
                      <span className="tabular-nums">
                        {p.completed}/{p.total} done
                      </span>
                    )}
                  </div>
                  <ProgressBar value={ready && p.total ? p.completed / p.total : 0} label={`${t.title} progress`} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
