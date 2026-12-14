"use client";

import { useEffect } from "react";
import { useProgress } from "@/state/progress";
import { resolveTheme } from "@/state/prefs";

let counter = 0;

/**
 * Renders every `figure[data-mermaid]` inside `root`. Mermaid is large, so it
 * is only downloaded on pages that actually contain a diagram. If rendering
 * fails, the diagram source stays visible as a readable fallback.
 */
export function useMermaid(root: React.RefObject<HTMLElement | null>, deps: unknown[] = []) {
  const { prefs } = useProgress();
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const figures = [...el.querySelectorAll<HTMLElement>("figure[data-mermaid]")];
    if (figures.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        const dark = resolveTheme(prefs) === "dark";
        const css = getComputedStyle(document.documentElement);
        const v = (n: string) => css.getPropertyValue(n).trim();
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          fontFamily: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
          themeVariables: {
            darkMode: dark,
            background: v("--surface"),
            primaryColor: v("--surface-2"),
            primaryTextColor: v("--text"),
            primaryBorderColor: v("--border-strong"),
            lineColor: v("--text-3"),
            secondaryColor: v("--accent-soft"),
            tertiaryColor: v("--surface"),
            fontSize: "14px",
            actorBkg: v("--surface-2"),
            actorBorder: v("--border-strong"),
            actorTextColor: v("--text"),
            signalColor: v("--text-2"),
            signalTextColor: v("--text"),
            noteBkgColor: v("--accent-soft"),
            noteTextColor: v("--text"),
            noteBorderColor: v("--border-strong"),
          },
        });
        for (const fig of figures) {
          if (cancelled) return;
          const source = fig.dataset.mermaid ?? "";
          try {
            const { svg } = await mermaid.render(`mmd-${++counter}`, source);
            if (cancelled) return;
            fig.querySelector(".mermaid-svg")?.remove();
            const holder = document.createElement("div");
            holder.className = "mermaid-svg";
            holder.innerHTML = svg;
            fig.appendChild(holder);
            fig.dataset.rendered = "true";
            fig.setAttribute("role", "img");
            fig.setAttribute("aria-label", "Diagram");
          } catch {
            fig.dataset.rendered = "false";
          }
        }
      } catch {
        /* offline and not cached: source fallback stays visible */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.theme, ...deps]);
}
