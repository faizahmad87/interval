import type { Lesson } from "../../types";

export const testingPyramid: Lesson = {
  id: "testing-pyramid",
  title: "The testing pyramid and test doubles",
  summary:
    "What unit, integration and end-to-end tests each catch, what they cost, why the slow ones flake, and when to use a mock, stub or fake.",
  minutes: 6,
  level: "foundation",
  tags: [
    "unit test",
    "integration test",
    "e2e",
    "end-to-end",
    "test pyramid",
    "testing trophy",
    "test doubles",
    "mock",
    "stub",
    "fake",
    "spy",
    "flaky tests",
    "testcontainers",
  ],
  concepts: [
    {
      id: "testing-pyramid-levels",
      name: "Test levels and their trade-offs",
      summary: "Unit, integration and end-to-end tests trade speed and precision against realism and confidence.",
    },
    {
      id: "testing-flakiness",
      name: "Test flakiness",
      summary: "A flaky test passes and fails on the same code, usually due to timing, shared state or external dependencies.",
    },
    {
      id: "testing-doubles",
      name: "Test doubles: stubs, mocks and fakes",
      summary: "Stand-ins for real dependencies: stubs return canned answers, mocks verify interactions, fakes are lightweight working implementations.",
    },
  ],

  intro: `The **testing pyramid** is a guideline for how to spread effort across test types: many fast **unit tests** at the base, fewer **integration tests** in the middle, and a small number of **end-to-end (e2e)** tests at the top. Each level up is slower, more expensive and more realistic.

The shape matters less than the reasoning behind it: catch each kind of bug at the cheapest level that can catch it. Pure logic bugs belong in unit tests; "our SQL doesn't match the schema" needs an integration test; "the login button doesn't submit" needs an e2e test. **Test doubles** (stubs, mocks, fakes) are what let lower levels isolate code from slow or unpredictable dependencies.`,

  why: `A slow, flaky suite is worse than useless: engineers stop trusting red builds, re-run until green, and real regressions slip through. A suite of only mocked unit tests has the opposite failure: everything passes while production breaks at the seams between components.

Knowing what each level catches lets you put a new test in the right place, delete tests that cost more than they protect, and diagnose why the CI pipeline takes 40 minutes.`,

  explanation: `### What each level catches

| | Unit | Integration | End-to-end |
| --- | --- | --- | --- |
| Scope | One function/class, dependencies replaced | Your code + one real dependency (DB, queue, HTTP API) | Whole deployed system via its UI or public API |
| Typical speed | Milliseconds | Tens of ms to seconds | Seconds to minutes |
| Catches | Logic, edge cases, branching | Wrong SQL, serialization, config, migrations, contract mismatches | Broken wiring, routing, auth, deploy config, critical user flows |
| Misses | Anything at a boundary | Cross-service flows, UI | Rarely misses, but is poor at pinpointing *why* |
| Flakiness | Very low | Low to moderate | Highest |

A failing unit test usually points at the exact line. A failing e2e test tells you "checkout is broken" and leaves the hunt to you.

### Where the cost comes from

- **Runtime**: e2e tests boot browsers, services and data; a suite of a few hundred can take tens of minutes without parallelism.
- **Setup and data**: integration and e2e tests need schema, seed data, and isolation between tests.
- **Maintenance**: e2e tests couple to UI selectors and timing; a cosmetic redesign can break dozens.

### Why higher-level tests flake

Most flakiness comes from a short list:

1. **Timing**: fixed \`sleep\`s, or asserting before an async operation completes. Wait for a condition instead.
2. **Shared state**: tests that depend on order, a shared database row, or a leftover file.
3. **External services**: real third-party APIs, DNS, rate limits.
4. **Nondeterminism**: current time, random IDs, unordered query results without \`ORDER BY\`.
5. **Resource contention**: parallel tests competing for ports or CPU in CI.

### Test doubles

"Mock" is often used loosely for all of these, but the distinctions are useful:

| Double | What it does | Example |
| --- | --- | --- |
| **Stub** | Returns canned answers; no assertions on it | \`rates.get = () => 1.1\` |
| **Mock** | Pre-programmed with expectations; the test verifies calls | \`expect(mailer.send).toHaveBeenCalledWith(...)\` |
| **Spy** | Wraps or records calls for later inspection | \`vi.spyOn(logger, "warn")\` |
| **Fake** | A working, simplified implementation | In-memory repository backed by a \`Map\` |

Rules of thumb:

- Use **stubs and fakes** for queries ("give me data"). Assert on the *outcome* of your code, not on how it asked.
- Use **mocks** for commands whose side effect *is* the behaviour you care about, e.g. "an email was sent", and only at boundaries you own.
- Heavy mocking of internal collaborators couples tests to implementation: a harmless refactor breaks them.
- A fake should itself be tested against the same contract tests as the real implementation, or it drifts.

### Pyramid, trophy, or something else?

Some teams favour a "testing trophy" with more integration tests, because containerised real dependencies (e.g. PostgreSQL via Testcontainers) are now cheap enough to run per test file. That's compatible with the underlying rule: test at the cheapest level that can catch the bug, and keep e2e for the few journeys that would be a disaster if broken.`,

  deepDives: [
    {
      title: "Contract tests between services",
      body: `In a system of services, a full e2e environment for every change becomes slow and fragile. **Consumer-driven contract tests** (e.g. Pact) let each consumer record the requests it makes and the response shapes it depends on. The provider's CI then replays those contracts against the real provider code.

This catches "provider renamed a field the mobile app uses" at the provider's build time, without deploying both sides together. It does not test business flows across services, so you still keep a handful of e2e smoke tests, but far fewer.

A lighter variant: generate types and validators from an OpenAPI or protobuf schema and fail the build when the schema changes incompatibly.`,
    },
  ],

  example: {
    title: "One feature, three levels",
    body: `Feature: applying a discount code at checkout.

\`\`\`ts
// Unit: pure pricing logic, no doubles needed at all
test("percentage code is capped at the max discount", () => {
  expect(applyDiscount(10_000, { kind: "pct", value: 50, maxCents: 2_000 })).toBe(8_000);
});
\`\`\`

\`\`\`ts
// Integration: real PostgreSQL in a container, real repository code
test("redeeming a single-use code twice fails", async () => {
  const repo = new PgDiscountCodes(pool); // pool -> throwaway test DB
  await repo.create({ code: "WELCOME", singleUse: true });
  await repo.redeem("WELCOME", "user-1");
  await expect(repo.redeem("WELCOME", "user-2")).rejects.toThrow(AlreadyRedeemed);
});
\`\`\`

\`\`\`ts
// E2E (Playwright): the critical path through the real UI
test("customer can apply a code and pay", async ({ page }) => {
  await page.goto("/cart");
  await page.getByLabel("Discount code").fill("WELCOME");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("total")).toHaveText("€80.00"); // auto-waits
});
\`\`\`

The capping rule has many edge cases, so it gets many unit tests. The uniqueness guarantee lives in a database constraint, so only an integration test can prove it. The e2e test covers one happy path and relies on auto-waiting assertions rather than \`sleep\`.`,
  },

  scenario: {
    title: "All green, production down",
    body: `A team's user-signup service had 95% line coverage, nearly all from unit tests that mocked the repository. A migration renamed \`users.email\` to \`users.email_address\`. Every test passed; signup failed in production immediately after deploy.

**What happened:** the mocks encoded the team's assumption about the schema, not the schema itself. No test exercised the real SQL against the migrated database.

**The fix:** they added integration tests for each repository, run against a PostgreSQL container with all migrations applied, and deleted dozens of unit tests that only asserted "the repository was called with X". The suite got slightly slower and caught the next schema mismatch before merge.`,
  },

  misconceptions: [
    {
      myth: "High code coverage means the system is well tested.",
      reality:
        "Coverage shows which lines ran, not whether meaningful assertions were made or whether components work together. Mock-heavy suites can reach high coverage and miss boundary bugs.",
    },
    {
      myth: "Flaky tests are just bad luck; re-running is a fine fix.",
      reality:
        "Flakiness has causes (timing, shared state, external calls, nondeterminism) and sometimes reveals real race conditions. Automatic retries hide both.",
    },
    {
      myth: "Mocks, stubs and fakes are interchangeable names for the same thing.",
      reality:
        "Stubs supply data, mocks verify interactions, fakes are working lightweight implementations. Choosing the wrong one couples tests to implementation details.",
    },
  ],

  questions: [
    {
      id: "testing-pyramid-q1",
      type: "mcq",
      conceptId: "testing-pyramid-levels",
      prompt: "Which bug is a unit test with a mocked repository *least* likely to catch?",
      options: [
        {
          text: "An off-by-one error in pagination arithmetic.",
          explanation:
            "Pure logic is exactly what unit tests catch well.",
        },
        {
          text: "A query that references a column renamed by a migration.",
          explanation:
            "Correct. The mock encodes your assumption about the schema; only running the real SQL against the real schema reveals the mismatch.",
        },
        {
          text: "A missing null check when a user has no address.",
          explanation:
            "A unit test can easily feed a user with no address and observe the failure.",
        },
        {
          text: "Wrong rounding when converting currencies.",
          explanation:
            "Deterministic arithmetic is ideal unit-test territory.",
        },
      ],
      answer: 1,
    },
    {
      id: "testing-pyramid-q2",
      type: "mcq",
      conceptId: "testing-doubles",
      prompt: "You replace a `UserRepository` with a class that stores users in a `Map` and implements every method. What kind of test double is this?",
      options: [
        {
          text: "A stub",
          explanation:
            "A stub returns fixed canned answers and has no real behaviour; this double actually stores and retrieves data.",
        },
        {
          text: "A mock",
          explanation:
            "A mock is defined by expectations on how it is called, which the test verifies. Nothing here is verifying calls.",
        },
        {
          text: "A fake",
          explanation:
            "Correct. A fake is a working implementation with a shortcut (memory instead of a database).",
        },
        {
          text: "A spy",
          explanation:
            "A spy records calls, often wrapping a real object. It isn't a reimplementation.",
        },
      ],
      answer: 2,
    },
    {
      id: "testing-pyramid-q3",
      type: "scenario",
      conceptId: "testing-flakiness",
      prompt:
        "An e2e test clicks 'Save', waits `sleep(500)`, then asserts a toast is visible. It fails about 1 run in 20 in CI but never locally. What's the best first fix?",
      options: [
        {
          text: "Increase the sleep to 2000 ms.",
          explanation:
            "This makes the test slower and only shifts the threshold; under CI load it can still fail.",
        },
        {
          text: "Mark the test to retry three times.",
          explanation:
            "Retries hide the symptom and the cost; they also hide a real slowness regression.",
        },
        {
          text: "Replace the sleep with an assertion that waits for the toast to appear, with a timeout.",
          explanation:
            "Correct. Condition-based waiting passes as soon as the state is reached and tolerates slower CI machines.",
        },
        {
          text: "Move the test to run only on developer laptops.",
          explanation:
            "That removes coverage from the pipeline that actually gates releases.",
        },
      ],
      answer: 2,
    },
    {
      id: "testing-pyramid-q4",
      type: "truefalse",
      conceptId: "testing-doubles",
      prompt:
        "Asserting that an internal helper was called with specific arguments is generally a good way to make unit tests robust to refactoring.",
      answer: false,
      explanation:
        "False. Verifying internal interactions couples the test to the implementation, so behaviour-preserving refactors break it. Assert on outcomes, and reserve mocks for side effects at boundaries.",
    },
  ],

  takeaways: [
    "Catch each class of bug at the cheapest test level that can catch it.",
    "Unit tests pinpoint logic bugs; integration tests catch boundary bugs; e2e tests protect a few critical journeys.",
    "Flakiness has concrete causes (timing, shared state, external services, nondeterminism) and should be fixed, not retried away.",
    "Use stubs and fakes for data, mocks only for side effects at boundaries, and assert on outcomes.",
    "Mocks encode your assumptions; only a test against the real dependency can falsify them.",
  ],
};
