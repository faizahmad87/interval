import type { ProgressRepository } from "./repository";
import type { ProgressSnapshot } from "./schema";

/**
 * Write-ahead journal in front of an async repository.
 *
 * IndexedDB transactions still in flight when the page unloads (tab closed,
 * app swiped away, hard navigation) can be aborted. Every write is first
 * recorded synchronously in localStorage and removed once the underlying
 * repository confirms it; leftovers are replayed on the next load.
 */
type Method = Exclude<keyof ProgressRepository, "kind" | "load">;
interface Entry {
  id: string;
  method: Method;
  arg: unknown;
}

export const JOURNAL_KEY = "interval:journal";

export class JournaledRepository implements ProgressRepository {
  constructor(
    private inner: ProgressRepository,
    private storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = localStorage,
  ) {}

  get kind() {
    return this.inner.kind;
  }

  private read(): Entry[] {
    try {
      return JSON.parse(this.storage.getItem(JOURNAL_KEY) || "[]");
    } catch {
      return [];
    }
  }
  private write(entries: Entry[]) {
    try {
      if (entries.length) this.storage.setItem(JOURNAL_KEY, JSON.stringify(entries));
      else this.storage.removeItem(JOURNAL_KEY);
    } catch {
      /* quota or blocked storage: fall back to plain async writes */
    }
  }

  private async run(method: Method, arg: unknown): Promise<void> {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    this.write([...this.read(), { id, method, arg }]);
    await (this.inner[method] as (a: unknown) => Promise<void>)(arg);
    this.write(this.read().filter((e) => e.id !== id));
  }

  async load(): Promise<ProgressSnapshot> {
    const pending = this.read();
    for (const e of pending) {
      try {
        await (this.inner[e.method] as (a: unknown) => Promise<void>)(e.arg);
      } catch {
        /* drop entries that can no longer apply */
      }
    }
    if (pending.length) this.write(this.read().filter((e) => !pending.some((p) => p.id === e.id)));
    return this.inner.load();
  }

  putLesson = (a: Parameters<ProgressRepository["putLesson"]>[0]) => this.run("putLesson", a);
  putAttempt = (a: Parameters<ProgressRepository["putAttempt"]>[0]) => this.run("putAttempt", a);
  putMastery = (a: Parameters<ProgressRepository["putMastery"]>[0]) => this.run("putMastery", a);
  putRevision = (a: Parameters<ProgressRepository["putRevision"]>[0]) => this.run("putRevision", a);
  deleteRevision = (id: string) => this.run("deleteRevision", id);
  putBookmark = (a: Parameters<ProgressRepository["putBookmark"]>[0]) => this.run("putBookmark", a);
  deleteBookmark = (id: string) => this.run("deleteBookmark", id);
  putActivity = (a: Parameters<ProgressRepository["putActivity"]>[0]) => this.run("putActivity", a);
  setLastLesson = (id: string) => this.run("setLastLesson", id);

  /** A full replace supersedes every earlier pending write. */
  async replaceAll(s: ProgressSnapshot) {
    const id = `r${Date.now().toString(36)}`;
    this.write([{ id, method: "replaceAll", arg: s }]);
    await this.inner.replaceAll(s);
    this.write(this.read().filter((e) => e.id !== id));
  }
}
