import { expect, test, type Page } from "@playwright/test";

const errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
});
test.afterEach(() => expect(errors, "no console errors").toEqual([]));

const nav = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Primary" }).filter({ visible: true }).getByRole("link", { name: new RegExp(`^${name}`) });

test("loads Today and navigates between sections", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome to Interval");
  await nav(page, "Explore").click();
  await expect(page.getByRole("heading", { name: "Explore", level: 1 })).toBeVisible();
  await expect(nav(page, "Explore")).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: /Database Internals/ }).click();
  await expect(page.getByRole("heading", { name: "Database Internals", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /Database indexing/ }).click();
  await expect(page.getByRole("heading", { name: "Database indexing", level: 1 })).toBeVisible();
  await nav(page, "Review").click();
  await expect(page.getByRole("heading", { name: "Review", level: 1 })).toBeVisible();
  await nav(page, "Progress").click();
  await expect(page.getByRole("heading", { name: "Progress", level: 1 })).toBeVisible();
});

test("every lesson and track page renders without horizontal overflow", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/explore/");
  const trackLinks = await page.locator('a[href^="/explore/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
  const lessons: string[] = [];
  for (const href of trackLinks) {
    await page.goto(href);
    lessons.push(...(await page.locator('main a[href^="/lesson/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!))));
  }
  expect(lessons.length).toBeGreaterThanOrEqual(32);
  for (const href of [...trackLinks, ...lessons]) {
    await page.goto(href);
    await expect(page.locator("h1")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${href}`).toBeLessThanOrEqual(0);
  }
});

test("reading progress, completion and bookmarks persist across reloads", async ({ page }) => {
  await page.goto("/lesson/deadlocks/");
  await page.getByRole("button", { name: "Bookmark lesson" }).click();
  await page.locator("#scenario").scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 50);
  await page.waitForTimeout(1500); // position save is debounced

  // Home shows it as "Continue learning"
  await page.goto("/");
  await expect(page.getByText("Continue learning")).toBeVisible();
  await expect(page.getByRole("link", { name: /Deadlocks/ }).first()).toBeVisible();

  // Reopen: resumes at the saved section
  await page.goto("/lesson/deadlocks/");
  await expect(page.getByRole("status").filter({ hasText: "Resumed at" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove bookmark" })).toBeVisible();

  // Complete manually; survives reload
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText("Completed — first revision is scheduled for tomorrow.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Completed — first revision is scheduled for tomorrow.")).toBeVisible();

  await page.goto("/progress/");
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "Bookmarks" }) }).getByText("Deadlocks")).toBeVisible();
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "Completed" }) }).getByText("Deadlocks")).toBeVisible();
});

test("lesson quiz evaluates answers, shows results and records the attempt", async ({ page }) => {
  await page.goto("/lesson/database-indexing/");
  const check = page.locator("#check");
  await check.scrollIntoViewIfNeeded();
  // Q1 (mcq): correct answer is A
  await check.getByRole("button", { name: /3–4 levels deep/ }).click();
  await expect(check.getByText("Correct", { exact: true })).toBeVisible();
  await check.getByRole("button", { name: "Next question" }).click();
  // Q2 (true/false): answer False (wrong)
  await check.getByRole("button", { name: "False" }).click();
  await expect(check.getByText("Not quite")).toBeVisible();
  await check.getByRole("button", { name: "Next question" }).click();
  // Q3 (scenario): think first, then pick the right option
  await check.getByRole("button", { name: /show options/ }).click();
  await check.getByRole("button", { name: "(tenant_id, created_at)", exact: false }).first().click();
  await check.getByRole("button", { name: "Next question" }).click();
  // Q4 (short answer): write, reveal, self-assess
  await check.getByLabel("Your answer").fill("Most rows match so a seq scan is cheaper.");
  await check.getByRole("button", { name: "Reveal reference answer" }).click();
  await check.getByRole("button", { name: "Partly" }).click();
  await check.getByRole("button", { name: "See results" }).click();
  await expect(check.getByText("2.5")).toBeVisible();
  await expect(check.getByText("2 to look at again.")).toBeVisible();
  await expect(check.getByRole("button", { name: "Retry" })).toBeVisible();
  await check.getByRole("button", { name: "Mark lesson complete" }).click();

  await page.goto("/progress/");
  await expect(page.getByText("Recent quizzes")).toBeVisible();
  await expect(page.getByText(/Database indexing · lesson check/)).toBeVisible();
  await expect(page.getByText("2.5/4")).toBeVisible();
});

test("revision is scheduled and a due review updates the schedule", async ({ page }) => {
  await page.goto("/lesson/tcp-handshake-and-reliability/");
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText(/Completed — first revision/)).toBeVisible();
  await page.goto("/review/");
  await expect(page.getByText("Nothing due right now")).toBeVisible();
  await expect(page.getByText(/tomorrow/).first()).toBeVisible();

  // Travel two days ahead: the lesson is now due.
  await page.clock.install({ time: Date.now() + 2 * 86_400_000 });
  await page.goto("/review/");
  await expect(page.getByText(/1 lesson is due/)).toBeVisible();
  await page.getByRole("button", { name: /Start review/ }).click();
  await page.getByRole("button", { name: "Show key takeaways" }).click();
  await page.getByRole("button", { name: /Test yourself/ }).click();
  // Answer whatever comes, quickly
  for (let i = 0; i < 3; i++) {
    const tf = page.getByRole("button", { name: "True", exact: true });
    const opt = page.getByRole("group", { name: "Options" }).getByRole("button").first();
    const show = page.getByRole("button", { name: /show options/ });
    const reveal = page.getByRole("button", { name: "Reveal reference answer" });
    if (await show.isVisible()) await show.click();
    if (await reveal.isVisible()) {
      await reveal.click();
      await page.getByRole("button", { name: "Got it" }).click();
    } else if (await tf.isVisible()) await tf.click();
    else await opt.click();
    const next = page.getByRole("button", { name: /Next question|Finish/ });
    await next.click();
    if (await page.getByRole("group", { name: "Rate your recall" }).isVisible()) break;
  }
  await page.getByRole("group", { name: "Rate your recall" }).getByRole("button", { name: /Got it/ }).click();
  await expect(page.getByRole("heading", { name: "Review complete" })).toBeVisible();
  await expect(page.getByText(/next in 3d/)).toBeVisible();
});

test("search finds lessons by title, concept and keyword", async ({ page }) => {
  await page.goto("/search/");
  const box = page.getByRole("searchbox");
  await box.fill("idempotency");
  await expect(page.getByRole("link", { name: /Idempotency/ }).first()).toBeVisible();
  await box.fill("three-way handshake");
  await expect(page.getByRole("link", { name: /TCP/ }).first()).toBeVisible();
  await box.fill("pgvector");
  await expect(page.getByRole("link", { name: /Embeddings/ }).first()).toBeVisible();
  await box.fill("zzzqqq");
  await expect(page.getByText(/No lessons match/)).toBeVisible();
});

test("theme preference persists", async ({ page }) => {
  await page.goto("/settings/");
  await page.getByRole("radio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/settings/");
  await page.getByRole("radio", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("export and import round-trip progress", async ({ page }) => {
  await page.goto("/lesson/rate-limiting/");
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText(/Completed — first revision/)).toBeVisible();
  await page.goto("/settings/");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const path = await download.path();
  const text = (await import("node:fs")).readFileSync(path!, "utf8");
  expect(JSON.parse(text).data.lessons["rate-limiting"].status).toBe("completed");

  // Wipe, then restore
  await page.getByRole("button", { name: "Reset progress…" }).click();
  await page.getByRole("button", { name: "Yes, delete everything" }).click();
  await page.goto("/progress/");
  await expect(page.getByText("Nothing completed yet")).toBeVisible();

  await page.goto("/settings/");
  await page.getByTestId("import-input").setInputFiles(path!);
  await expect(page.getByText(/1 completed/)).toBeVisible();
  await page.getByRole("button", { name: "Replace and import" }).click();
  await expect(page.getByText("Progress restored from backup.")).toBeVisible();
  await page.goto("/progress/");
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "Completed" }) }).getByText("Rate limiting")).toBeVisible();

  // Invalid files are rejected readably
  await page.goto("/settings/");
  await page.getByTestId("import-input").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByText(/doesn't look like an Interval backup/)).toBeVisible();
});

test("quick learning entry points work", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: /2-minute concept/ }).click();
  await expect(page.getByText("2-minute concept", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Another concept/ }).click();
  await expect(page.getByRole("link", { name: /Read the full lesson/ })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: /Quick quiz/ }).click();
  await expect(page.getByRole("heading", { name: "Quick quiz" })).toBeVisible();
  await expect(page.getByText("1 / 5")).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: /5-minute lesson/ }).click();
  await expect(page).toHaveURL(/\/lesson\//);
});

test("writes survive leaving the page immediately (journaled storage)", async ({ page }) => {
  for (const id of ["mvcc", "idempotency", "deadlocks"]) {
    await page.goto(`/lesson/${id}/`);
    await page.getByRole("button", { name: "Mark complete" }).click();
    // no waiting: navigate away right away
  }
  await page.goto("/progress/");
  const completed = page.locator("section", { has: page.getByRole("heading", { name: "Completed" }) });
  for (const t of ["MVCC", "Idempotency", "Deadlocks"]) await expect(completed.getByText(t).first()).toBeVisible();
});
