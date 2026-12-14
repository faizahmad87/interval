// Post-build: writes out/sw.js with a precache list of every page and the
// static assets those pages reference. Lazily-loaded chunks (e.g. Mermaid)
// are cached at runtime when first used.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const OUT = new URL("../out", import.meta.url).pathname;
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const files = walk(OUT);
const htmlFiles = files.filter((f) => f.endsWith("index.html"));

const urls = new Set([`${BASE}/`, `${BASE}/manifest.webmanifest`, `${BASE}/icons/icon-192.png`, `${BASE}/icons/icon.svg`]);
for (const f of htmlFiles) {
  const rel = relative(OUT, f).replace(/index\.html$/, "");
  urls.add(`${BASE}/${rel}`);
  const html = readFileSync(f, "utf8");
  for (const m of html.matchAll(/(?:src|href)="([^"]*\/_next\/static\/[^"]+)"/g)) urls.add(m[1]);
}
// Fonts are referenced from CSS rather than HTML; precache them too.
for (const f of files) if (f.includes("/_next/static/media/")) urls.add(`${BASE}/${relative(OUT, f)}`);
const list = [...urls].sort();
const version = createHash("sha256").update(list.join("\n")).update(String(Date.now())).digest("hex").slice(0, 12);
const template = readFileSync(new URL("./sw-template.js", import.meta.url), "utf8");
writeFileSync(join(OUT, "sw.js"), template.replace("__VERSION__", version).replace("__BASE__", BASE).replace("__PRECACHE__", JSON.stringify(list)));
console.log(`sw.js: ${list.length} precached URLs (version ${version})`);
