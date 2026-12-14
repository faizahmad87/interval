import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LessonReader, type RenderedLesson } from "@/components/lesson/lesson-reader";
import { getCatalog } from "@/content/catalog";
import { allLessons, getLesson } from "@/content/curriculum";
import { renderMarkdown } from "@/lib/markdown";

export const dynamicParams = false;

export function generateStaticParams() {
  return allLessons.map(({ lesson }) => ({ lessonId: lesson.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ lessonId: string }> }): Promise<Metadata> {
  const { lessonId } = await params;
  const loc = getLesson(lessonId);
  return loc ? { title: loc.lesson.title, description: loc.lesson.summary } : {};
}

export default async function LessonPage({ params }: { params: Promise<{ lessonId: string }> }) {
  const { lessonId } = await params;
  const loc = getLesson(lessonId);
  if (!loc) notFound();
  const { lesson, order } = loc;
  const catalog = getCatalog();
  const md = (s: string) => renderMarkdown(s);

  const rendered: RenderedLesson = {
    meta: catalog.lessons[lesson.id],
    concepts: lesson.concepts,
    html: {
      intro: await md(lesson.intro),
      why: await md(lesson.why),
      explanation: await md(lesson.explanation),
      deepDives: await Promise.all((lesson.deepDives ?? []).map(async (d) => ({ title: d.title, html: await md(d.body) }))),
      example: { title: lesson.example.title, html: await md(lesson.example.body) },
      scenario: { title: lesson.scenario.title, html: await md(lesson.scenario.body) },
    },
    misconceptions: lesson.misconceptions,
    questions: lesson.questions,
    takeaways: lesson.takeaways,
    prev: order > 0 ? catalog.lessons[catalog.order[order - 1]] : null,
    next: order + 1 < catalog.order.length ? catalog.lessons[catalog.order[order + 1]] : null,
  };

  return <LessonReader lesson={rendered} />;
}
