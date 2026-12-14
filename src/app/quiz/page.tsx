import type { Metadata } from "next";
import { QuickQuizView } from "@/components/views/quick-quiz-view";
import { getQuestionBank } from "@/content/catalog";

export const metadata: Metadata = { title: "Quick quiz" };

export default function QuizPage() {
  return <QuickQuizView bank={getQuestionBank()} />;
}
