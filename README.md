# Interval

**Learn in the gaps.** A mobile-first, local-first app for strengthening computer science fundamentals, software engineering and system design in 2–6 minute sessions — the time a build, a test run or a coding agent takes.

Open it, continue where you left off, learn one thing, answer a question, and get back to work. Concepts come back for revision on a spaced schedule (1 → 3 → 7 → 14 → 30 days).

## What's inside

- **Today** — continue the last unfinished lesson (resumes at the section you were reading), quick entry points (2-minute concept, 5-minute lesson, quick quiz, continue reading), lessons due for revision, and a small overview (completed, time, streak, active tracks).
- **Explore** — 8 tracks → modules → lessons. 40 lessons are written; topics not yet written are listed per module as "coming later".
- **Lessons** — every lesson has: the idea · why it matters · how it works (with optional "go deeper" sections) · example · real-world scenario · misconceptions · knowledge check · takeaways. Syntax-highlighted code, tables and Mermaid diagrams (loaded only on pages that have one).
- **Knowledge checks** — multiple choice (with why-not-the-others), true/false, scenarios (think first, then reveal options) and short answers (write, compare to a reference, self-assess). Score, mistakes with explanations, retry; every attempt is saved.
- **Review** — spaced repetition per lesson: recall the key ideas, answer up to 3 questions (previously-missed first), then rate *Forgot / Hard / Got it*. A rating is suggested from your score; you decide.
- **Progress** — completed, in progress, due, weak concepts (based only on your real answers), concept mastery, per-track progress, bookmarks, quiz history, last 14 days.
- **Search** (`/` from anywhere) — lessons, tracks, concepts, keywords.
- **Settings** — light/dark/system theme, sans/serif lesson font, text size, JSON export/import, reset.
- **PWA** — installable; every page is precached for offline reading.

## Tech stack

- Next.js 16 (App Router) as a **static export** — no server; every page is prebuilt HTML.
- TypeScript, Tailwind CSS v4, Lucide icons.
- Content is typed TypeScript data (`src/content`), rendered at build time with unified/remark/rehype + **Shiki** (dual light/dark themes). Full lesson bodies never ship in client bundles.
- Progress in **IndexedDB** (via `idb`) behind a `ProgressRepository` interface, fronted by a small write-ahead journal in localStorage so a write isn't lost if the app is closed mid-transaction.
- Vitest (unit) and Playwright (end-to-end, 4 viewports).

## How progress is stored

Everything stays in your browser on this device — no account, no server, no analytics.

| Data | Where |
| --- | --- |
| Lesson progress (started/completed, reading position, time), quiz attempts, concept mastery, revision schedule + history, bookmarks, daily activity | IndexedDB database `interval` |
| Preferences (theme, font, text size) | `localStorage["interval:prefs"]` (read before first paint to avoid a theme flash) |
| Writes not yet confirmed by IndexedDB | `localStorage["interval:journal"]` (replayed on next load) |

Use **Settings → Export backup** to save a JSON file and **Import backup** on another device to restore it. The app asks the browser for persistent storage so data isn't evicted under storage pressure.

## Run locally

Requires Node 20+ (22 recommended).

```bash
npm install
npm run dev          # http://localhost:3000 (development)

npm run build        # static export to ./out + service worker
npm start            # serve ./out on http://localhost:3000
```

The service worker only registers in production builds.

## Tests

```bash
npm run lint
npm run typecheck
npm test             # unit tests: SRS, mastery, streaks, search, question selection, backup, journal, content validation
npm run build && npm run test:e2e   # Playwright: small phone, phone, tablet, desktop
```

`src/content/validate.test.ts` checks the whole curriculum: unique kebab-case ids, answer indices in range, every question tied to one of its lesson's concepts, required sections present.

## Adding content

1. Create `src/content/tracks/<track>/<lesson-id>.ts` exporting a `Lesson` (see `src/content/types.ts` and `databases/database-indexing.ts` as the reference lesson).
2. Add it to a module's `lessons` in that track's `index.ts` (and remove it from `planned`).
3. `npm test` validates it. New tracks are registered in `src/content/curriculum.ts`.

## Deploying

`.github/workflows/deploy.yml` lints, type-checks, tests, builds with `NEXT_PUBLIC_BASE_PATH=/<repo-name>` and deploys `out/` to GitHub Pages. Any static host works: build and upload `out/`.

## Project layout

```
src/
  app/            routes (Today, explore, lesson/[id], review, progress, search, quiz, snapshot, settings)
  components/     UI: app shell, lesson reader, quiz, views
  content/        curriculum data, types, validation, catalog/search index builders
  lib/            pure logic: dates, srs, mastery, stats, search, quiz selection, markdown (build-time)
  state/          React providers: progress store, catalog, selectors, preferences
  storage/        persistence: schema, repository interface, IndexedDB, journal, backup
e2e/              Playwright tests
scripts/          service worker + icon generation
```

## Designed to grow

The repository interface, serializable content model and static catalog are the seams for future cross-device sync, accounts, a database-backed content store or tutoring features — none of which are implemented yet.
