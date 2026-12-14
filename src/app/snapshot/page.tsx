import type { Metadata } from "next";
import { SnapshotView, type SnapshotData } from "@/components/views/snapshot-view";
import { allLessons } from "@/content/curriculum";
import { renderMarkdown } from "@/lib/markdown";

export const metadata: Metadata = { title: "2-minute concept" };

export default async function SnapshotPage() {
  const snapshots: Record<string, SnapshotData> = {};
  for (const { lesson } of allLessons) {
    snapshots[lesson.id] = {
      lessonId: lesson.id,
      introHtml: await renderMarkdown(lesson.intro),
      concepts: lesson.concepts,
      takeaways: lesson.takeaways,
      question: lesson.questions.find((q) => q.type === "mcq" || q.type === "truefalse") ?? null,
    };
  }
  return <SnapshotView snapshots={snapshots} />;
}
