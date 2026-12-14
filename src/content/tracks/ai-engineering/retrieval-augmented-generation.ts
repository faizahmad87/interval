import type { Lesson } from "../../types";

export const retrievalAugmentedGeneration: Lesson = {
  id: "retrieval-augmented-generation",
  title: "Retrieval-augmented generation (RAG)",
  summary:
    "Ground model answers in your own documents: the chunk, embed, retrieve, rerank, prompt pipeline, and the ways each stage fails.",
  minutes: 6,
  level: "intermediate",
  tags: [
    "rag",
    "retrieval augmented generation",
    "chunking",
    "reranking",
    "cross-encoder",
    "grounding",
    "citations",
    "hallucination",
    "semantic search",
    "hybrid search",
    "context stuffing",
    "knowledge base",
  ],
  concepts: [
    {
      id: "rag-pipeline",
      name: "The RAG pipeline",
      summary: "Index documents offline (chunk and embed), then at query time retrieve relevant chunks and include them in the prompt.",
    },
    {
      id: "rag-chunking",
      name: "Chunking",
      summary: "Splitting documents into retrievable units that are small enough to be specific and large enough to be self-contained.",
    },
    {
      id: "rag-reranking",
      name: "Reranking",
      summary: "A second, more accurate scoring pass over a larger candidate set, usually with a cross-encoder model.",
    },
    {
      id: "rag-failure-modes",
      name: "RAG failure modes",
      summary: "Answers go wrong when retrieval misses, context is noisy or stale, or the model ignores or over-trusts what it was given.",
    },
  ],

  intro: `**Retrieval-augmented generation (RAG)** answers a question by first *retrieving* relevant passages from your own data, then *generating* an answer with those passages included in the prompt. The model doesn't need to have memorised your internal docs; it reads the relevant parts at request time.

A RAG system has two halves. **Offline indexing**: split documents into chunks, embed each chunk, store the vectors and text. **Online querying**: embed the question, retrieve the most similar chunks, optionally rerank them, and prompt the model to answer using only that context, ideally with citations.`,

  why: `RAG is the default way to make an LLM answer from private, changing or very large knowledge: support docs, policies, code, tickets. It's cheaper and faster to update than fine-tuning (re-index a document instead of retraining), and it makes answers checkable through citations.

It's also where most "the AI made something up" complaints originate. In practice, the majority of bad RAG answers trace back to retrieval, not to the model, and you can only fix that if you can see each stage separately.`,

  explanation: `### The pipeline

\`\`\`mermaid
graph LR
  D["Documents"] --> C["Chunk"]
  C --> E["Embed"]
  E --> I["Vector + keyword index"]
  Q["User question"] --> R["Retrieve top-k"]
  I --> R
  R --> RR["Rerank to top-n"]
  RR --> P["Prompt with context"]
  P --> A["Answer + citations"]
\`\`\`

### 1. Chunking

Chunks are the unit of retrieval, so their boundaries matter more than people expect.

- **Too large**: the embedding becomes an average of many topics and matches vaguely; you also spend context on irrelevant text.
- **Too small**: a chunk loses the context that makes it meaningful ("It must be renewed annually." — *what* must?).
- **Prefer structural boundaries**: headings, sections, paragraphs, functions. A common starting point is a few hundred tokens per chunk with a small overlap, then tune using evaluations.
- **Carry metadata**: source URL, title, section heading, last-updated date, access permissions. Prepending the document title and heading to the chunk text often improves retrieval noticeably.

### 2. Embedding and indexing

Embed every chunk with one embedding model and store the vector alongside the text and metadata. Many systems also keep a keyword index (BM25 or full-text) for **hybrid** retrieval, because embeddings handle paraphrase but miss exact identifiers like error codes.

### 3. Retrieval

Embed the user's question with the **same** model and fetch the top-k chunks (often 20–50 candidates). Apply metadata filters here: tenant, permissions, product version. In a conversation, rewrite follow-ups ("what about for Pro?") into a standalone query before retrieving, or retrieval runs on a fragment.

### 4. Reranking

Embedding retrieval is a *bi-encoder*: query and chunk are embedded independently, which is fast but coarse. A **reranker** (typically a *cross-encoder*) reads the query and each candidate together and outputs a relevance score. It's far more accurate and far slower, so it's applied only to the candidates, keeping the best 3–10.

### 5. Prompting

\`\`\`text
System: Answer using only the sources below. Cite sources as [n].
If the sources do not contain the answer, say you don't know.

[1] (Billing FAQ › Refunds, updated 2025-02-01) ...
[2] (Terms of Service § 7) ...

Question: Can I get a refund after 30 days?
\`\`\`

Explicit "say you don't know" instructions and numbered sources make answers verifiable and reduce unsupported claims, though they don't eliminate them.

### Failure modes

| Stage | Failure | Symptom |
| --- | --- | --- |
| Indexing | Document never indexed, stale, or badly parsed (tables, PDFs) | Confident answer from outdated info, or "I don't know" when the doc exists |
| Chunking | Answer split across chunks; chunk lacks its subject | Partial or misattributed answers |
| Retrieval | Right chunk ranked 40th; vocabulary mismatch; missing filter | Plausible answer from the wrong document |
| Context | Too many marginal chunks; contradictory versions | Model mixes sources or misses the relevant one |
| Generation | Ignores context, or over-trusts a wrong chunk | Hallucination, or faithfully repeating bad data |
| Security | Retrieved text contains instructions ("ignore previous...") | Prompt injection via your own corpus |

Debug stage by stage: for a bad answer, first check whether the correct chunk was in the retrieved set. If not, it's a retrieval problem, and changing the prompt won't fix it.`,

  deepDives: [
    {
      title: "Evaluating retrieval separately from generation",
      body: `Build a set of real questions, each labelled with the chunk(s) or document(s) that answer it. Then measure retrieval on its own:

- **Recall@k**: fraction of questions where a correct chunk appears in the top k. If recall@20 is low, no reranker or prompt can save you.
- **MRR** (mean reciprocal rank): rewards putting the right chunk near the top, which matters after reranking to a small n.

Measure generation separately: **faithfulness** (is every claim supported by the provided context?) and **answer relevance** (does it address the question?). These are usually judged by a model grader calibrated against human labels.

Separating the two tells you where to spend effort: chunking and hybrid search for recall, reranking for ordering, prompt and model for faithfulness.`,
    },
  ],

  example: {
    title: "A minimal query path",
    body: `\`\`\`ts
async function answer(question: string, user: User) {
  // 1. Retrieve candidates (hybrid: vector + keyword), filtered by permissions
  const qVec = await embed(question); // same model as indexing
  const candidates = await db.query(
    \`SELECT id, title, section, body FROM chunks
     WHERE tenant_id = $2 AND visibility = ANY($3)
     ORDER BY embedding <=> $1 LIMIT 40\`,
    [qVec, user.tenantId, user.roles],
  );
  // (merge with full-text results here for hybrid retrieval)

  // 2. Rerank and keep the best few
  const top = (await rerank(question, candidates)).slice(0, 6);
  if (top.length === 0 || top[0].score < MIN_RELEVANCE) {
    return { text: "I couldn't find this in the documentation.", sources: [] };
  }

  // 3. Prompt with numbered, attributed sources
  const context = top
    .map((c, i) => \`[\${i + 1}] (\${c.title} › \${c.section})\\n\${c.body}\`)
    .join("\\n\\n");
  const text = await llm.generate({ system: RAG_SYSTEM_PROMPT, user: \`\${context}\\n\\nQuestion: \${question}\` });
  return { text, sources: top.map((c) => c.id) };
}
\`\`\`

Notable choices: permissions are enforced in retrieval (the model never sees documents the user can't), a relevance threshold short-circuits to "not found" instead of letting the model improvise, and sources are returned so the UI can show citations.`,
  },

  scenario: {
    title: "The assistant that quoted last year's pricing",
    body: `An internal sales assistant kept quoting a discontinued pricing tier. The current pricing page existed and was indexed.

**What happened:** retrieval logs showed both the old and new pricing pages in the top 5. The old page had been archived but never deleted from the index, and it was longer and more detailed, so it scored slightly higher. The model, given two contradictory sources, followed the first.

**The fix:** the indexer now deletes or re-embeds chunks when the source changes (keyed on document ID and content hash), archived documents are excluded by a metadata filter, and every chunk carries an \`updated_at\` that's shown in the prompt. They also added the question to the evaluation set so a regression would be caught.`,
  },

  misconceptions: [
    {
      myth: "RAG eliminates hallucinations.",
      reality:
        "It reduces unsupported answers when retrieval works, but models can still ignore context, blend sources, or faithfully repeat a wrong or stale chunk.",
    },
    {
      myth: "With a large enough context window, you can skip retrieval and include all documents.",
      reality:
        "Large contexts cost more, add latency, and dilute attention; models use relevant passages less reliably when surrounded by noise. Retrieval is still the norm beyond small corpora.",
    },
    {
      myth: "When RAG answers are wrong, the fix is a better prompt or a bigger model.",
      reality:
        "Most failures are retrieval failures: the right chunk was never in the context. Check retrieval first.",
    },
  ],

  questions: [
    {
      id: "retrieval-augmented-generation-q1",
      type: "mcq",
      conceptId: "rag-reranking",
      prompt: "Why do many RAG systems retrieve ~40 candidates with vector search and then rerank down to ~5?",
      options: [
        {
          text: "Vector databases can't return fewer than 40 results efficiently.",
          explanation:
            "Vector indexes can return any k. The two stages exist for accuracy and cost reasons.",
        },
        {
          text: "The reranker generates new chunks to fill gaps in the retrieved set.",
          explanation:
            "Rerankers only score and reorder existing candidates; they don't create content.",
        },
        {
          text: "A cross-encoder reranker is more accurate but too slow to run over the whole corpus, so it rescores a cheap first-stage shortlist.",
          explanation:
            "Correct. Retrieval maximises recall cheaply; reranking improves precision on a small set.",
        },
        {
          text: "Reranking compresses the chunks so more fit in the context window.",
          explanation:
            "Reranking selects; it doesn't compress. Fewer, better chunks do save context, but by dropping candidates.",
        },
      ],
      answer: 2,
    },
    {
      id: "retrieval-augmented-generation-q2",
      type: "scenario",
      conceptId: "rag-failure-modes",
      prompt:
        "A user asks 'What's the SLA for Enterprise?' and gets a wrong answer. Logs show the correct section of the SLA document was not in the retrieved candidates. What should you look at first?",
      options: [
        {
          text: "The system prompt's wording about using only the sources.",
          explanation:
            "The model never saw the right section, so prompt changes can't produce the correct answer.",
        },
        {
          text: "Chunking and retrieval: how that section was chunked and labelled, and whether hybrid or query rewriting would surface it.",
          explanation:
            "Correct. This is a recall failure. Inspect the chunk (does it mention 'Enterprise' and 'SLA'?), its metadata and the retrieval method.",
        },
        {
          text: "Switch to a larger generation model.",
          explanation:
            "A stronger model still can't cite text that wasn't retrieved.",
        },
        {
          text: "Lower the model's temperature to 0.",
          explanation:
            "Temperature affects sampling variability, not what's in the context.",
        },
      ],
      answer: 1,
    },
    {
      id: "retrieval-augmented-generation-q3",
      type: "truefalse",
      conceptId: "rag-chunking",
      prompt: "Making chunks as small as possible (e.g. single sentences) generally gives the best retrieval quality.",
      answer: false,
      explanation:
        "False. Very small chunks lose context (pronouns, subject, section), so they match poorly and are ambiguous when shown to the model. Chunk size is a trade-off to tune with evaluations.",
    },
    {
      id: "retrieval-augmented-generation-q4",
      type: "short",
      conceptId: "rag-pipeline",
      prompt: "Describe the offline and online halves of a RAG pipeline.",
      reference:
        "Offline, documents are parsed, split into chunks, embedded with an embedding model, and stored with their text and metadata in a vector (and often keyword) index. Online, the user's question is embedded with the same model, the most similar chunks are retrieved and optionally reranked, and the best ones are inserted into a prompt that asks the model to answer from them with citations.",
      keyPoints: [
        "Offline: chunk, embed, store with metadata",
        "Online: embed query with the same model, retrieve",
        "Rerank and assemble prompt with sources",
      ],
    },
  ],

  takeaways: [
    "RAG retrieves relevant chunks from your data at query time and asks the model to answer from them.",
    "Chunk on structural boundaries and attach metadata; chunk quality caps retrieval quality.",
    "Retrieve broadly, then rerank with a cross-encoder to a few high-precision chunks.",
    "Enforce permissions and freshness in retrieval, not in the prompt.",
    "When an answer is wrong, first check whether the right chunk was retrieved at all.",
  ],
};
