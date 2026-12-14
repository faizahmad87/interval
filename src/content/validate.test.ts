import { describe, expect, it } from "vitest";
import type { LearningTrack } from "./types";
import { validateCurriculum } from "./validate";

const modules = import.meta.glob<{ default: LearningTrack }>("./tracks/*/index.ts", { eager: true });
const tracks = Object.values(modules).map((m) => m.default);

describe("curriculum content", () => {
  it("finds track files", () => {
    expect(tracks.length).toBeGreaterThan(0);
  });
  it("is structurally valid", () => {
    expect(validateCurriculum(tracks)).toEqual([]);
  });
});
