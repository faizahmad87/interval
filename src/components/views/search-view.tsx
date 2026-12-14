"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { search, type SearchDoc } from "@/lib/search";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { lessonState } from "@/state/selectors";
import { StatusDot } from "../status-dot";
import { EmptyState } from "../ui";

const SUGGESTIONS = ["index", "TCP", "deadlock", "idempotency", "cache", "CAP", "embeddings", "git", "TLS", "garbage collection"];

export function SearchView({ docs }: { docs: SearchDoc[] }) {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const hits = search(docs, query, 30);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="sr-only">Search</h1>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search lessons, topics, concepts…"
          aria-label="Search lessons, topics and concepts"
          enterKeyHint="search"
          autoComplete="off"
          className="h-12 w-full rounded-xl border border-line bg-surface pl-11 pr-11 text-[16px] placeholder:text-fg-3 focus:border-accent focus:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button type="button" onClick={() => { setQ(""); input.current?.focus(); }} aria-label="Clear search" className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-fg-3 hover:text-fg">
            <X className="size-4" />
          </button>
        )}
      </div>

      {!query.trim() ? (
        <div className="mt-6">
          <p className="mb-2 text-[13px] text-fg-3">Try</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => setQ(s)} className="min-h-9 rounded-full border border-line bg-surface px-3.5 text-[14px] text-fg-2 hover:border-line-strong hover:text-fg">
                {s}
              </button>
            ))}
          </div>
        </div>
      ) : hits.length === 0 ? (
        <div className="mt-6">
          <EmptyState title={`No lessons match “${query}”`}>Try a broader term, or browse by track in Explore.</EmptyState>
        </div>
      ) : (
        <div className="mt-4">
          <p className="mb-2 text-[13px] text-fg-3" aria-live="polite">
            {hits.length} {hits.length === 1 ? "result" : "results"}
          </p>
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {hits.map(({ doc, matched }) => (
              <li key={doc.lessonId}>
                <Link href={`/lesson/${doc.lessonId}`} className="flex gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
                  <span className="mt-0.5">
                    <StatusDot state={ready ? lessonState(data, doc.lessonId) : "new"} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15px] font-medium leading-snug">{doc.title}</span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">{doc.summary}</span>
                    <span className="mt-1 block truncate text-[12px] text-fg-3">
                      {doc.trackTitle} · {catalog.lessons[doc.lessonId]?.minutes} min
                      {matched && matched !== "text" && ` · matches “${matched}”`}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
