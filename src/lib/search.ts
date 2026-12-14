export interface SearchDoc {
  lessonId: string;
  title: string;
  summary: string;
  trackTitle: string;
  moduleTitle: string;
  concepts: string[];
  tags: string[];
  headings: string[];
  body: string; // lower-cased plain text for keyword matching
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
  matched: string; // what matched, for display
}

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9+#./ -]/g, " ");

function fieldScore(field: string, term: string, weight: number): number {
  const f = normalize(field);
  if (!f.includes(term)) return 0;
  const wordStart = new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(f);
  return weight * (f === term ? 3 : wordStart ? 2 : 1);
}

/**
 * Tiny ranked keyword search. Every query term must match somewhere in the
 * document (AND semantics); fields are weighted title > concepts/tags > headings > body.
 */
export function search(docs: SearchDoc[], query: string, limit = 20): SearchHit[] {
  const terms = normalize(query).split(/\s+/).filter((t) => t.length > 0);
  if (terms.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const doc of docs) {
    let total = 0;
    let matched = "";
    let allMatch = true;
    for (const term of terms) {
      const candidates: [number, string][] = [
        [fieldScore(doc.title, term, 10), "title"],
        ...doc.concepts.map((c): [number, string] => [fieldScore(c, term, 6), c]),
        ...doc.tags.map((t): [number, string] => [fieldScore(t, term, 5), t]),
        [fieldScore(doc.trackTitle, term, 3), doc.trackTitle],
        [fieldScore(doc.moduleTitle, term, 3), doc.moduleTitle],
        [fieldScore(doc.summary, term, 3), "summary"],
        ...doc.headings.map((h): [number, string] => [fieldScore(h, term, 3), h]),
        [doc.body.includes(term) ? 1 : 0, "text"],
      ];
      const best = candidates.reduce((a, b) => (b[0] > a[0] ? b : a), [0, ""] as [number, string]);
      if (best[0] === 0) {
        allMatch = false;
        break;
      }
      total += best[0];
      if (!matched && best[1] !== "title" && best[1] !== "summary") matched = best[1];
    }
    if (allMatch) hits.push({ doc, score: total, matched });
  }
  return hits.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title)).slice(0, limit);
}
