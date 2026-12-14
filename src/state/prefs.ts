import { DEFAULT_PREFS, type UserPreferences } from "@/storage/schema";

/**
 * Preferences live in localStorage (not IndexedDB) because they must be read
 * synchronously before first paint to avoid a theme flash.
 */
export const PREFS_KEY = "interval:prefs";

export function readPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writePrefs(p: UserPreferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked — preferences just won't persist */
  }
}

export function resolveTheme(p: UserPreferences): "light" | "dark" {
  if (p.theme !== "system") return p.theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyPrefs(p: UserPreferences) {
  const el = document.documentElement;
  const theme = resolveTheme(p);
  el.dataset.theme = theme;
  el.dataset.readingFont = p.readingFont;
  el.dataset.textSize = p.textSize;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#111112" : "#fafaf9");
}

/** Inlined into <head>; mirrors applyPrefs without imports. */
export const PREFS_BOOT_SCRIPT = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  PREFS_KEY,
)})||"{}");var t=p.theme==="light"||p.theme==="dark"?p.theme:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");var d=document.documentElement;d.dataset.theme=t;d.dataset.readingFont=p.readingFont||"sans";d.dataset.textSize=p.textSize||"m";}catch(e){document.documentElement.dataset.theme="light";}})();`;
