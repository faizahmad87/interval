import type { Metadata } from "next";
import { SearchView } from "@/components/views/search-view";
import { buildSearchDocs } from "@/content/search-index";

export const metadata: Metadata = { title: "Search" };

export default function SearchPage() {
  return <SearchView docs={buildSearchDocs()} />;
}
