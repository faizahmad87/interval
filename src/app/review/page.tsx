import type { Metadata } from "next";
import { ReviewView } from "@/components/views/review-view";
import { getQuestionBank, getTakeaways } from "@/content/catalog";

export const metadata: Metadata = { title: "Review" };

export default function ReviewPage() {
  return <ReviewView bank={getQuestionBank()} takeaways={getTakeaways()} />;
}
