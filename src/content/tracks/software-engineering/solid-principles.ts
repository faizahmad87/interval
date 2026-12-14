import type { Lesson } from "../../types";

export const solidPrinciples: Lesson = {
  id: "solid-principles",
  title: "SOLID principles",
  summary:
    "Five design heuristics for code that is easy to change, what each one looks like in TypeScript, and when applying them makes things worse.",
  minutes: 6,
  level: "foundation",
  tags: [
    "solid",
    "single responsibility",
    "srp",
    "open closed",
    "ocp",
    "liskov substitution",
    "lsp",
    "interface segregation",
    "isp",
    "dependency inversion",
    "dip",
    "object-oriented design",
    "oop",
  ],
  concepts: [
    {
      id: "solid-single-responsibility",
      name: "Single Responsibility Principle",
      summary: "A module should have one reason to change, meaning it serves one actor or concern.",
    },
    {
      id: "solid-open-closed",
      name: "Open/Closed Principle",
      summary: "You should be able to add behaviour by adding code rather than editing stable code.",
    },
    {
      id: "solid-liskov-substitution",
      name: "Liskov Substitution Principle",
      summary: "A subtype must honour the contract of its base type so callers never need to know which one they have.",
    },
    {
      id: "solid-interface-segregation",
      name: "Interface Segregation Principle",
      summary: "Clients should depend only on the methods they actually use.",
    },
    {
      id: "solid-dependency-inversion",
      name: "Dependency Inversion Principle",
      summary: "High-level policy should depend on abstractions it owns, not on low-level details.",
    },
  ],

  intro: `**SOLID** is five design heuristics, collected by Robert C. Martin, for keeping code cheap to change: **S**ingle responsibility, **O**pen/closed, **L**iskov substitution, **I**nterface segregation and **D**ependency inversion. They all attack the same problem: a change in one place forcing edits, re-tests and redeploys in many others.

They are heuristics, not laws. Each one trades a little indirection for a little flexibility. Applied where change actually happens, they make code easier to work with; applied everywhere "just in case", they produce a maze of one-method interfaces and factories nobody needs.`,

  why: `Most of an engineer's time goes into changing existing code, not writing new code. When a small feature request touches eight files, or a fix in billing breaks reporting, the cause is usually one of the problems SOLID names: a class doing too much, a subclass that breaks its parent's promises, or business logic welded to a specific database client.

The names also give you a shared vocabulary in code review. "This violates LSP" is shorter, and more precise, than "this feels wrong".`,

  explanation: `### S — Single Responsibility

"One reason to change" means one *actor* or concern, not "one method". A class that computes an invoice total, renders it as HTML and emails it changes when finance changes tax rules, when design changes the template, and when ops switches email provider.

\`\`\`ts
// Violation: three concerns in one class
class InvoiceService {
  total(inv: Invoice) { /* tax rules */ }
  toHtml(inv: Invoice) { /* template */ }
  send(inv: Invoice) { /* SMTP */ }
}

// Fix: split along the axes of change
class InvoiceCalculator { total(inv: Invoice): Money { /* ... */ } }
class InvoiceRenderer { toHtml(inv: Invoice): string { /* ... */ } }
class InvoiceMailer { send(to: string, html: string): Promise<void> { /* ... */ } }
\`\`\`

### O — Open/Closed

Code should be open to extension but closed to modification. In practice: when a \`switch\` on a type tag keeps growing, and the same switch appears in several places, replace it with polymorphism or a lookup table so a new case is *added*, not edited in.

\`\`\`ts
// Violation: every new method means editing this function (and its twins elsewhere)
function fee(method: "card" | "sepa", amount: number) {
  switch (method) {
    case "card": return amount * 0.029 + 30;
    case "sepa": return 35;
  }
}

// Fix: each method carries its own behaviour
interface PaymentMethod { fee(amount: number): number }
const card: PaymentMethod = { fee: (a) => a * 0.029 + 30 };
const sepa: PaymentMethod = { fee: () => 35 };
\`\`\`

A single switch in one place is fine. TypeScript's exhaustiveness checking on discriminated unions makes it safe, and often clearer than a class hierarchy.

### L — Liskov Substitution

If code works with a \`Base\`, it must work with any subtype without special cases. Subtypes may not strengthen preconditions, weaken postconditions, or throw where the base doesn't.

\`\`\`ts
// Violation: ReadOnlyStore breaks the Store contract
class Store { save(k: string, v: string) { /* ... */ } }
class ReadOnlyStore extends Store {
  save() { throw new Error("read-only"); } // callers of Store now crash
}

// Fix: model the capability honestly
interface Reader { get(k: string): string | undefined }
interface Writer { save(k: string, v: string): void }
\`\`\`

The tell-tale sign of an LSP violation is \`if (x instanceof Special)\` in calling code.

### I — Interface Segregation

Don't force a client to depend on methods it doesn't use. A \`UserRepository\` with 20 methods makes every consumer (and every test fake) carry all 20.

\`\`\`ts
// Fix: the report job declares only what it needs
interface ActiveUserSource { listActive(since: Date): Promise<User[]> }
async function weeklyReport(users: ActiveUserSource) { /* ... */ }
\`\`\`

TypeScript's structural typing makes this cheap: the full repository satisfies \`ActiveUserSource\` without declaring it.

### D — Dependency Inversion

High-level policy (business rules) should not import low-level detail (a specific database or HTTP client). Both depend on an abstraction, and the abstraction is **owned by the high-level side**.

\`\`\`ts
// Violation: domain logic imports infrastructure
import { pgPool } from "../infra/pg";
async function upgradePlan(userId: string) { await pgPool.query(/* ... */); }

// Fix: the domain defines the port; infra implements it
interface Subscriptions { setPlan(userId: string, plan: Plan): Promise<void> }
async function upgradePlan(subs: Subscriptions, userId: string) {
  await subs.setPlan(userId, "pro");
}
\`\`\`

This is what makes dependency injection and fast unit tests possible.

### Being pragmatic

| Signal to apply a principle | Signal you're over-applying it |
| --- | --- |
| The same change keeps touching unrelated code | Interfaces with exactly one implementation and no test double |
| A switch on type is duplicated in 3+ places | Factories that build one thing |
| Tests need a real database to check a pricing rule | Ten files to follow one request |

Introduce an abstraction when you have a second concrete need (a second implementation, a test double, a real axis of change), not before.`,

  deepDives: [
    {
      title: "LSP beyond inheritance: contracts and the square/rectangle problem",
      body: `The classic example: \`Square extends Rectangle\`. Mathematically a square *is* a rectangle, but if \`Rectangle\` has independent \`setWidth\` and \`setHeight\`, a \`Square\` must change both together. Code like this then breaks:

\`\`\`ts
function stretch(r: Rectangle) {
  r.setWidth(10);
  r.setHeight(5);
  console.assert(r.area() === 50); // fails for Square
}
\`\`\`

The lesson is that LSP is about **behavioural contracts**, not "is-a" in the real world. It applies equally to interfaces with no inheritance at all: if one \`Cache\` implementation silently drops writes over 1 MB and another doesn't, they are not substitutable even though both type-check. Document the contract (preconditions, postconditions, errors) and test every implementation against the same contract test suite.`,
    },
  ],

  example: {
    title: "Refactoring a notification sender",
    body: `Starting point: one function that knows about every channel and the SMTP client.

\`\`\`ts
import { smtp } from "./smtp";
import { twilio } from "./twilio";

export async function notify(user: User, msg: string) {
  if (user.prefers === "email") await smtp.send(user.email, msg);
  else if (user.prefers === "sms") await twilio.sms(user.phone!, msg);
  // adding push means editing here, and tests need SMTP + Twilio mocks
}
\`\`\`

After (OCP + DIP + ISP, and no more):

\`\`\`ts
export interface Channel { send(user: User, msg: string): Promise<void> }

export function makeNotifier(channels: Record<User["prefers"], Channel>) {
  return (user: User, msg: string) => channels[user.prefers].send(user, msg);
}

// composition root
const notify = makeNotifier({
  email: { send: (u, m) => smtp.send(u.email, m) },
  sms: { send: (u, m) => twilio.sms(u.phone!, m) },
});
\`\`\`

Adding push is now a new entry, and a test passes a fake \`Channel\` that records calls. Note what was *not* added: no abstract base class, no channel factory, no plugin registry.`,
  },

  scenario: {
    title: "The 'clean' codebase nobody could navigate",
    body: `A team adopted a rule: every class gets an interface, every interface gets a factory. Six months later, adding a field to the signup form touched \`ISignupController\`, \`SignupControllerImpl\`, \`ISignupService\`, \`SignupServiceFactory\`, \`ISignupValidator\` and more. New hires needed a day to trace one request. Almost every interface had a single implementation and tests used a mocking library rather than the interfaces.

**What happened:** principles were applied mechanically rather than where change actually occurred. The indirection had cost but no payoff.

**The decision:** they removed interfaces with one implementation and no test seam, kept abstractions at real boundaries (payment provider, email, database, clock), and wrote a short guideline: "Introduce an interface when there's a second implementation or a test double that needs it."`,
  },

  misconceptions: [
    {
      myth: "Single Responsibility means a class should do only one thing or have one method.",
      reality:
        "It means one *reason to change*: one actor or concern. A class with several methods that all change together for the same reason is fine.",
    },
    {
      myth: "Dependency inversion means using a DI container or framework.",
      reality:
        "DIP is about the direction of source-code dependencies: policy depends on abstractions it owns. Passing an interface into a constructor by hand satisfies it fully.",
    },
    {
      myth: "Following SOLID everywhere always produces better code.",
      reality:
        "Every abstraction costs indirection. Applied without a real axis of change, SOLID produces speculative interfaces and factories that make code harder to read.",
    },
  ],

  questions: [
    {
      id: "solid-principles-q1",
      type: "mcq",
      conceptId: "solid-liskov-substitution",
      prompt:
        "A `FileStorage` class has `write(path, data)`. A new `S3Storage extends FileStorage` throws `NotSupported` when `data` exceeds 5 GB. Which principle is most directly at risk?",
      options: [
        {
          text: "Single Responsibility",
          explanation:
            "SRP concerns how many reasons a module has to change. The problem here is that the subtype behaves differently from what callers of the base expect.",
        },
        {
          text: "Interface Segregation",
          explanation:
            "ISP is about clients depending on methods they don't use. The method is used; its contract is what changed.",
        },
        {
          text: "Liskov Substitution",
          explanation:
            "Correct. The subtype strengthens a precondition (size limit) and throws where the base doesn't, so code written for `FileStorage` can break when handed `S3Storage`.",
        },
        {
          text: "Open/Closed",
          explanation:
            "Adding a subclass is extension, which OCP encourages. The issue is that the extension isn't substitutable.",
        },
      ],
      answer: 2,
    },
    {
      id: "solid-principles-q2",
      type: "truefalse",
      conceptId: "solid-dependency-inversion",
      prompt:
        "Under the Dependency Inversion Principle, the interface a domain service depends on should ideally be defined alongside the infrastructure code that implements it.",
      answer: false,
      explanation:
        "False. The abstraction is owned by the high-level (domain) side, so the source-code dependency points from infrastructure to domain. Defining it in the infra package keeps the domain dependent on infra.",
    },
    {
      id: "solid-principles-q3",
      type: "scenario",
      conceptId: "solid-open-closed",
      prompt:
        "A `switch (order.kind)` with 3 cases appears once, in a pricing function covered by tests. A teammate wants to replace it with a `PricingStrategy` interface, three classes and a factory. What do you recommend?",
      options: [
        {
          text: "Do the refactor now; switches always violate Open/Closed.",
          explanation:
            "A single, well-tested switch over a closed union is easy to read, and TypeScript can check it for exhaustiveness. The refactor adds cost without a current benefit.",
        },
        {
          text: "Keep the switch for now; refactor if it gets duplicated or new kinds start arriving frequently.",
          explanation:
            "Correct. OCP pays off when the same change keeps editing the same code in several places. Until then, the simplest correct code wins.",
        },
        {
          text: "Replace it with nested `if` statements to avoid the switch.",
          explanation:
            "Same structure, worse readability. This changes syntax, not design.",
        },
        {
          text: "Move the switch into the database as a stored procedure.",
          explanation:
            "That moves business logic further from tests and code review without addressing extensibility.",
        },
      ],
      answer: 1,
    },
    {
      id: "solid-principles-q4",
      type: "short",
      conceptId: "solid-single-responsibility",
      prompt:
        "Explain what 'one reason to change' means in the Single Responsibility Principle, using an example.",
      reference:
        "It means a module should serve one actor or concern, so only one kind of requirement change forces it to change. For example, a `ReportService` that computes figures, formats a PDF and uploads to S3 changes when finance, design or ops change their minds; splitting it isolates those changes. It does not mean one method per class.",
      keyPoints: [
        "Reason to change = actor or concern, not method count",
        "Concrete example of mixed concerns",
        "Splitting isolates unrelated changes",
      ],
    },
  ],

  takeaways: [
    "SOLID is five heuristics for limiting how far a change ripples through code.",
    "SRP is about one reason to change (one actor), not one method.",
    "An LSP violation often shows up as `instanceof` checks or subclasses that throw `NotSupported`.",
    "DIP means domain code owns the interfaces and infrastructure implements them; no framework required.",
    "Add an abstraction when a second implementation, a test double or a real axis of change needs it.",
  ],
};
