"use client";

import { useEffect, useRef } from "react";
import { useProgress } from "@/state/progress";

const IDLE_AFTER_MS = 90_000; // stop counting after 90s without interaction
const FLUSH_EVERY_MS = 15_000;

/**
 * Counts genuinely active seconds on a screen: tab visible and the user has
 * interacted (scroll, touch, key, pointer) recently. Flushes periodically and
 * when the page is hidden, so closing the app mid-lesson still records time.
 */
export function useActiveTime(lessonId?: string) {
  const { addTime, ready } = useProgress();
  const addRef = useRef(addTime);
  useEffect(() => {
    addRef.current = addTime;
  }, [addTime]);

  useEffect(() => {
    if (!ready) return;
    let lastInput = Date.now();
    let lastTick = Date.now();
    let pending = 0;

    const tick = () => {
      const now = Date.now();
      const active = document.visibilityState === "visible" && now - lastInput < IDLE_AFTER_MS;
      if (active) pending += Math.min(now - lastTick, 5_000);
      lastTick = now;
    };
    const flush = () => {
      tick();
      const secs = Math.floor(pending / 1000);
      if (secs > 0) {
        pending -= secs * 1000;
        addRef.current(secs, lessonId);
      }
    };
    const onInput = () => {
      tick();
      lastInput = Date.now();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
      else {
        lastTick = Date.now();
        lastInput = Date.now();
      }
    };

    const t1 = setInterval(tick, 1_000);
    const t2 = setInterval(flush, FLUSH_EVERY_MS);
    const events = ["scroll", "pointerdown", "keydown", "touchstart", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, onInput, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      flush();
      clearInterval(t1);
      clearInterval(t2);
      events.forEach((e) => window.removeEventListener(e, onInput));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [ready, lessonId]);
}
