"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Compass, Repeat2, Search, Settings, Sun } from "lucide-react";
import { useCatalog } from "@/state/catalog";
import { useProgress } from "@/state/progress";
import { dueRevisions } from "@/state/selectors";
import { cx } from "./ui";

const NAV = [
  { href: "/", label: "Today", icon: Sun, match: (p: string) => p === "/" || p.startsWith("/snapshot") || p.startsWith("/quiz") },
  { href: "/explore", label: "Explore", icon: Compass, match: (p: string) => p.startsWith("/explore") || p.startsWith("/lesson") },
  { href: "/review", label: "Review", icon: Repeat2, match: (p: string) => p.startsWith("/review") },
  { href: "/progress", label: "Progress", icon: BarChart3, match: (p: string) => p.startsWith("/progress") },
] as const;

function useDueCount() {
  const catalog = useCatalog();
  const { data, ready } = useProgress();
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);
  return ready && now ? dueRevisions(catalog, data, now).length : 0;
}

function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 rounded-md text-[15px] font-semibold tracking-[-0.01em]" aria-label="Interval — Today">
      <svg viewBox="0 0 24 24" className="size-[22px]" aria-hidden>
        <rect x="1" y="1" width="22" height="22" rx="6" className="fill-fg" />
        <path d="M7 16.5V7.5M12 16.5V10M17 16.5V12.5" className="stroke-bg" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      Interval
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const due = useDueCount();

  // "/" focuses search from anywhere (unless typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input, textarea, [contenteditable=true]")) return;
      e.preventDefault();
      router.push("/search");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-bg/85 backdrop-blur-md supports-[backdrop-filter]:bg-bg/75">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {NAV.map(({ href, label, match }) => {
              const active = match(pathname);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "relative rounded-md px-3 py-1.5 text-[14px] font-medium transition-colors",
                    active ? "bg-surface-2 text-fg" : "text-fg-2 hover:text-fg",
                  )}
                >
                  {label}
                  {label === "Review" && due > 0 && (
                    <span className="ml-1.5 rounded-full bg-accent-soft px-1.5 py-px text-[11px] font-semibold text-accent-fg">{due}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Link
              href="/search"
              aria-label="Search lessons"
              className={cx(
                "flex h-10 items-center gap-2 rounded-lg px-2.5 text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg md:border md:border-line md:pr-2 md:text-[13px]",
                pathname.startsWith("/search") && "text-fg",
              )}
            >
              <Search className="size-[18px] md:size-4" aria-hidden />
              <span className="hidden md:inline">Search</span>
              <kbd className="hidden rounded border border-line px-1.5 font-sans text-[11px] text-fg-3 md:inline">/</kbd>
            </Link>
            <Link
              href="/settings"
              aria-label="Settings"
              aria-current={pathname.startsWith("/settings") ? "page" : undefined}
              className="grid size-10 place-items-center rounded-lg text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg aria-[current=page]:text-fg"
            >
              <Settings className="size-[18px]" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-5xl px-4 pb-[calc(88px+env(safe-area-inset-bottom))] pt-6 sm:px-6 md:pb-16 md:pt-10">
        {children}
      </main>

      <nav
        aria-label="Primary"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/90 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid h-14 max-w-md grid-cols-4">
          {NAV.map(({ href, label, icon: Icon, match }) => {
            const active = match(pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors",
                  active ? "text-fg" : "text-fg-3",
                )}
              >
                <Icon className="size-[21px]" strokeWidth={active ? 2.1 : 1.7} aria-hidden />
                {label}
                {label === "Review" && due > 0 && (
                  <span className="absolute left-[calc(50%+6px)] top-1.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-white dark:text-[#111112]">
                    {due}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
