import type { Lesson } from "../../types";

export const dependencyInjection: Lesson = {
  id: "dependency-injection",
  title: "Dependency injection",
  summary:
    "Pass collaborators in instead of reaching out for them: constructor injection, a single composition root, and why it makes testing easy, with no framework required.",
  minutes: 5,
  level: "foundation",
  tags: [
    "di",
    "dependency injection",
    "inversion of control",
    "ioc",
    "constructor injection",
    "composition root",
    "service locator",
    "di container",
    "testability",
  ],
  concepts: [
    {
      id: "di-constructor-injection",
      name: "Constructor injection",
      summary: "An object receives the collaborators it needs as constructor (or function) parameters instead of creating or importing them.",
    },
    {
      id: "di-composition-root",
      name: "Composition root",
      summary: "The single place near the program's entry point where concrete implementations are created and wired together.",
    },
    {
      id: "di-test-seams",
      name: "Injection as a test seam",
      summary: "Injected dependencies can be replaced with fakes or stubs in tests without module mocking.",
    },
  ],

  intro: `**Dependency injection (DI)** means an object is *given* the things it depends on rather than creating or looking them up itself. Instead of \`new PostgresClient()\` inside \`OrderService\`, the service takes a client as a constructor parameter and whoever builds the service decides which client to pass.

That's all DI is. Frameworks and containers can automate the wiring, but the technique is just parameters. The payoff is that the same code can run against a real database in production and an in-memory fake in a test, and that every dependency is visible in a constructor signature.`,

  why: `Code that creates its own dependencies is hard to test and hard to reconfigure. If \`OrderService\` imports a module-level database client, every unit test needs a database or a module-mocking trick, and swapping the payment provider means editing business logic.

DI moves those decisions to one place. It's the practical mechanism behind the Dependency Inversion Principle, and it's how most well-tested backends in TypeScript, Go, Java and C# are structured, with or without a container.`,

  explanation: `### Hidden vs explicit dependencies

\`\`\`ts
// Hidden: dependencies are reached for, not received
import { db } from "./db";
import { stripe } from "./stripe";

export class CheckoutService {
  async checkout(cartId: string) {
    const cart = await db.carts.find(cartId);
    await stripe.charge(cart.total);
    // also calls Date.now() and crypto.randomUUID() directly
  }
}
\`\`\`

Reading the class signature tells you nothing about what it touches. Testing it requires intercepting module imports.

### Constructor injection

\`\`\`ts
export interface Carts { find(id: string): Promise<Cart> }
export interface Payments { charge(amountCents: number): Promise<ChargeId> }
export interface Clock { now(): Date }

export class CheckoutService {
  constructor(
    private carts: Carts,
    private payments: Payments,
    private clock: Clock,
  ) {}

  async checkout(cartId: string) {
    const cart = await this.carts.find(cartId);
    if (cart.expiresAt < this.clock.now()) throw new CartExpired(cartId);
    return this.payments.charge(cart.totalCents);
  }
}
\`\`\`

Every dependency is in the signature, the object is fully usable once constructed, and fields can be immutable. In functional style the same idea is a factory: \`makeCheckout({ carts, payments, clock })\` returning functions.

Other forms exist: **setter injection** (assign after construction) and **method injection** (pass per call). Prefer constructor injection; setter injection allows half-initialised objects.

### The composition root

Somewhere, concrete objects must be created. Do it in **one place**, as close to the entry point as possible (\`main.ts\`, the server bootstrap, the Lambda handler module):

\`\`\`ts
// main.ts: the composition root
const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
const carts = new PgCarts(pool);
const payments = new StripePayments(new Stripe(env.STRIPE_KEY));
const clock: Clock = { now: () => new Date() };

const checkout = new CheckoutService(carts, payments, clock);
startHttpServer({ checkout });
\`\`\`

Everything below the root receives its dependencies; nothing below it calls \`new\` on infrastructure. Lifetimes are explicit too: the pool is created once and shared.

### DI vs service locator

A **service locator** is a global registry that code queries: \`container.get("payments")\`. It looks similar but reintroduces hidden dependencies: the class signature no longer says what it needs, and missing registrations fail at runtime deep in a call. Injecting the container itself into classes is the same anti-pattern.

### Do you need a container?

| Hand wiring | DI container (NestJS, InversifyJS, tsyringe, Spring...) |
| --- | --- |
| Plain code, type-checked, easy to step through | Less boilerplate when the graph has hundreds of nodes |
| Wiring errors are compile errors | Wiring errors often surface at startup |
| Usually enough for a service with dozens of components | Adds scopes (per-request), lifecycle hooks, decorators |

Many teams never outgrow a 50-line composition root. Reach for a container when the wiring itself becomes the maintenance problem.`,

  deepDives: [
    {
      title: "Per-request dependencies without a container",
      body: `Some dependencies vary per request: the authenticated user, a request-scoped logger with a correlation ID, a database transaction. Two hand-rolled approaches:

**Factory per request.** The root builds long-lived things once and a function builds the request-scoped graph:

\`\`\`ts
function servicesFor(req: Request) {
  const log = baseLogger.child({ requestId: req.id });
  return { checkout: new CheckoutService(carts, payments, clock, log) };
}
\`\`\`

**Unit of work.** For transactions, inject a function that runs a callback with transaction-bound repositories:

\`\`\`ts
await uow.run(async ({ carts, orders }) => { /* same tx */ });
\`\`\`

Avoid storing request data in module-level variables; in Node.js, concurrent requests share the same module state. If you need implicit context (e.g. for logging), \`AsyncLocalStorage\` is the supported mechanism.`,
    },
  ],

  example: {
    title: "Testing the checkout with fakes, no mocking library",
    body: `\`\`\`ts
import { test, expect } from "vitest";

class FakePayments implements Payments {
  charges: number[] = [];
  async charge(amountCents: number) {
    this.charges.push(amountCents);
    return "ch_test_1";
  }
}

const fixedClock = (iso: string): Clock => ({ now: () => new Date(iso) });

test("rejects expired carts without charging", async () => {
  const carts: Carts = {
    find: async () => ({ id: "c1", totalCents: 4200, expiresAt: new Date("2025-01-01T00:00:00Z") }),
  };
  const payments = new FakePayments();
  const svc = new CheckoutService(carts, payments, fixedClock("2025-01-02T00:00:00Z"));

  await expect(svc.checkout("c1")).rejects.toThrow(CartExpired);
  expect(payments.charges).toEqual([]);
});
\`\`\`

The test runs in milliseconds, needs no network or database, and controls time exactly. Without injection, testing "expired cart" would mean freezing the global clock and intercepting the Stripe module.`,
  },

  scenario: {
    title: "The flaky test that depended on the time of day",
    body: `A test for "orders placed after 17:00 ship the next day" passed on laptops but failed in CI at certain times of day. The service called \`new Date()\` directly and compared the local hour; CI runners were in UTC while developers were in UTC+1, so whether "now" was before or after 17:00 depended on the machine and the wall clock.

**The fix:** introduce a \`Clock\` interface, inject it through the constructor, and wire \`{ now: () => new Date() }\` in the composition root. Tests pass a fixed clock with explicit time-zone-aware timestamps. The team then grepped for other direct \`Date.now()\` and \`Math.random()\` calls in domain code and injected them too, which also made two other intermittent failures disappear.`,
  },

  misconceptions: [
    {
      myth: "Dependency injection requires a framework or container.",
      reality:
        "DI is passing dependencies as parameters. A container only automates wiring; a hand-written composition root is often clearer and fully type-checked.",
    },
    {
      myth: "Passing a container into a class so it can fetch what it needs is dependency injection.",
      reality:
        "That is the *service locator* pattern. It hides the real dependencies and moves wiring errors to runtime.",
    },
    {
      myth: "Every dependency should be injected, including pure helpers like a date formatter.",
      reality:
        "Inject things that cross a boundary or are nondeterministic (I/O, time, randomness, config). Pure, stable functions can simply be imported.",
    },
  ],

  questions: [
    {
      id: "dependency-injection-q1",
      type: "mcq",
      conceptId: "di-composition-root",
      prompt: "Where should concrete infrastructure objects (DB pools, HTTP clients) be constructed in a DI-style application?",
      options: [
        {
          text: "Inside each service's constructor, so services are self-contained.",
          explanation:
            "That is exactly what DI avoids: the service would be welded to one implementation and hard to test.",
        },
        {
          text: "Lazily in a global registry that services query when needed.",
          explanation:
            "That is a service locator. It hides dependencies and defers wiring failures to runtime.",
        },
        {
          text: "In each test file, with production code importing them from there.",
          explanation:
            "Production code must not depend on test code. Tests build their own graph with fakes.",
        },
        {
          text: "In one composition root near the entry point, which wires everything together.",
          explanation:
            "Correct. One place creates and connects concrete implementations and controls their lifetimes; everything else receives them.",
        },
      ],
      answer: 3,
    },
    {
      id: "dependency-injection-q2",
      type: "truefalse",
      conceptId: "di-constructor-injection",
      prompt:
        "Constructor injection is generally preferred over setter injection because the object is fully initialised and its dependencies are visible in its signature.",
      answer: true,
      explanation:
        "True. Setter injection allows an object to exist without required collaborators, which leads to null checks or runtime failures.",
    },
    {
      id: "dependency-injection-q3",
      type: "scenario",
      conceptId: "di-test-seams",
      prompt:
        "A function `sendReminders()` imports a module-level `mailer` and calls `Date.now()`. Tests use `vi.mock('./mailer')` and fake timers, and break whenever the module path changes. What's the most robust fix?",
      options: [
        {
          text: "Make it `sendReminders({ mailer, clock })` and pass fakes in tests; wire real ones in the composition root.",
          explanation:
            "Correct. Explicit parameters remove the need for module mocking and global timer patching, and survive file moves.",
        },
        {
          text: "Switch to a different mocking library with path aliases.",
          explanation:
            "The tests would still depend on module layout and global state; the coupling remains.",
        },
        {
          text: "Delete the unit tests and rely on end-to-end tests that send real email.",
          explanation:
            "Slower, flakier and costlier feedback, and you lose control over time-based edge cases.",
        },
        {
          text: "Export the mailer as a mutable variable that tests can reassign.",
          explanation:
            "This works but is global mutable state: tests can leak into each other and the dependency is still hidden.",
        },
      ],
      answer: 0,
    },
    {
      id: "dependency-injection-q4",
      type: "short",
      conceptId: "di-constructor-injection",
      prompt: "What is the difference between dependency injection and the Dependency Inversion Principle?",
      reference:
        "Dependency Inversion is a design principle about the direction of dependencies: high-level policy depends on abstractions it owns, and low-level details implement them. Dependency injection is a technique for supplying an object's collaborators from outside, usually via its constructor. DI is the common way to realise DIP, but you can inject concrete classes without inverting anything.",
      keyPoints: [
        "DIP is a principle about dependency direction and abstraction ownership",
        "DI is a mechanism: pass collaborators in",
        "DI is how DIP is usually implemented, but they are not the same",
      ],
    },
  ],

  takeaways: [
    "Dependency injection means receiving collaborators as parameters instead of creating or importing them.",
    "Prefer constructor injection: dependencies are explicit and objects are complete once built.",
    "Wire concrete implementations in one composition root near the entry point.",
    "Injecting I/O, time and randomness makes unit tests fast and deterministic without module mocking.",
    "A container is optional; a service locator is an anti-pattern that hides dependencies.",
  ],
};
