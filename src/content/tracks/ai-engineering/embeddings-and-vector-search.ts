import type { Lesson } from "../../types";

export const embeddingsAndVectorSearch: Lesson = {
  id: "embeddings-and-vector-search",
  title: "Embeddings and vector search",
  summary:
    "How text becomes a vector whose direction encodes meaning, how cosine similarity compares them, and how ANN indexes like HNSW find neighbours fast.",
  minutes: 6,
  level: "foundation",
  tags: [
    "embeddings",
    "vector",
    "vector database",
    "semantic search",
    "cosine similarity",
    "dot product",
    "nearest neighbour",
    "knn",
    "ann",
    "hnsw",
    "ivfflat",
    "pgvector",
    "recall",
  ],
  concepts: [
    {
      id: "embedding-vectors",
      name: "Embeddings",
      summary: "A model maps an input to a fixed-length vector so that semantically similar inputs land close together.",
    },
    {
      id: "embedding-cosine-similarity",
      name: "Cosine similarity",
      summary: "The cosine of the angle between two vectors; for unit-length vectors it equals their dot product.",
    },
    {
      id: "vector-ann-hnsw",
      name: "Approximate nearest neighbour indexes (HNSW)",
      summary: "Index structures that trade a little recall for orders-of-magnitude faster similarity search; HNSW uses a layered proximity graph.",
    },
  ],

  intro: `An **embedding** is a fixed-length list of numbers (a vector, commonly a few hundred to a few thousand dimensions) produced by a model from a piece of text, an image or other input. The model is trained so that inputs with similar meaning produce vectors pointing in similar directions: "reset my password" and "I can't log in" end up close together, even though they share no words.

**Vector search** means: embed the query, then find the stored vectors nearest to it, usually by **cosine similarity**. Doing that exactly over millions of vectors is slow, so real systems use **approximate nearest neighbour (ANN)** indexes such as **HNSW**, which return almost all of the true nearest neighbours in a tiny fraction of the time.`,

  why: `Embeddings power semantic search, retrieval-augmented generation, deduplication, recommendations and clustering. If you build anything that retrieves context for an LLM, you are choosing an embedding model, a similarity metric, an index and its tuning parameters, and each choice affects result quality and latency.

Getting the basics wrong is quietly damaging: mixing vectors from two embedding models, using the wrong distance operator for the index, or an ANN setting that drops relevant results all produce plausible-looking but worse answers rather than errors.`,

  explanation: `### What the numbers mean

No single dimension has a human-readable meaning. What matters is **geometry**: distances and angles between vectors. An embedding model is trained (often contrastively) to pull related pairs together and push unrelated ones apart, so "nearby in vector space" approximates "related in meaning" *as that model understands it*.

Consequences:

- Vectors from **different models**, or different versions of one model, live in different spaces and **must not be compared**. Changing models means re-embedding everything.
- Quality is domain-dependent. A general-purpose model may not separate "Kafka consumer lag" from "Kafka the author" well in your context; evaluate on your own data.
- Embeddings capture topical similarity well and precise facts poorly: "refund allowed" and "refund not allowed" can be very close.

### Measuring similarity

\`\`\`text
cosine(a, b) = (a · b) / (|a| × |b|)        range: -1 … 1
\`\`\`

Cosine looks only at direction, ignoring length. Many embedding models output **unit-normalised** vectors; then cosine similarity equals the plain **dot product**, which is cheaper to compute, and Euclidean distance ranks results in the same order. Use the metric the model was trained for (its documentation says), and make sure your index uses the same one.

| Metric | Use when |
| --- | --- |
| Cosine similarity | Default for most text embeddings |
| Dot product | Vectors are normalised (equivalent to cosine), or the model was trained for it |
| Euclidean (L2) | The model specifies it; same ranking as cosine on normalised vectors |

### Why exact search doesn't scale

Exact k-nearest-neighbour search compares the query with **every** vector: for 10 million 1,024-dimension vectors that's about 10 billion multiply-adds per query, plus reading roughly 40 GB of float32 data. Fine for thousands of rows, too slow for interactive search at millions.

### ANN indexes: HNSW

**HNSW** (Hierarchical Navigable Small World) builds a multi-layer graph. Every vector is a node linked to a handful of near neighbours. Upper layers are sparse, with long-range links; the bottom layer contains every node.

\`\`\`mermaid
graph TD
  Q["Query vector"] --> L2["Top layer: few nodes, long links"]
  L2 -->|"greedy walk to closest node"| L1["Middle layer: more nodes"]
  L1 -->|"descend and refine"| L0["Bottom layer: all nodes"]
  L0 --> R["Best k candidates from a beam of size ef"]
\`\`\`

A search enters at the top, greedily moves to the neighbour closest to the query, drops a layer, and repeats, finally exploring a candidate list at the bottom. It visits a small fraction of the nodes.

Key trade-offs:

- **Recall, not exactness.** It may miss some true neighbours. A larger search beam (\`ef_search\`) improves recall at the cost of latency.
- **Build cost and memory.** HNSW indexes are slow to build and largely need to sit in memory to be fast.
- **Alternatives.** IVF indexes cluster vectors and search only the nearest clusters (cheaper to build, usually lower recall at the same speed). Quantisation (e.g. product quantisation) compresses vectors to cut memory at some accuracy cost.

### Filters complicate things

"Nearest 10 documents **where tenant_id = 42**" is harder than it looks. If the index is searched first and filtered afterwards, a selective filter can leave fewer than 10 results. Approaches differ by system: pre-filtering, iterative scanning, per-tenant partitions. Test filtered queries explicitly.`,

  deepDives: [
    {
      title: "Hybrid search: vectors plus keywords",
      body: `Embeddings are weak at exact tokens: error codes (\`E1103\`), SKUs, function names and rare proper nouns. Keyword search (BM25, or PostgreSQL full-text search) is strong at exactly those and weak at paraphrase.

**Hybrid search** runs both and merges results. A simple, robust merge is **Reciprocal Rank Fusion (RRF)**:

\`\`\`text
score(doc) = Σ over result lists  1 / (k + rank_in_list)     (k is commonly 60)
\`\`\`

RRF needs no score normalisation, because it uses only ranks. Teams commonly find that hybrid retrieval plus a reranker beats either method alone on their own evaluation sets; measure on yours.`,
    },
  ],

  example: {
    title: "Semantic search in PostgreSQL with pgvector",
    body: `\`\`\`sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE docs (
  id        bigserial PRIMARY KEY,
  tenant_id bigint NOT NULL,
  body      text NOT NULL,
  embedding vector(768) NOT NULL   -- must match your embedding model's dimension
);

-- HNSW index using cosine distance
CREATE INDEX docs_embedding_hnsw ON docs
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
\`\`\`

Query: \`<=>\` is pgvector's **cosine distance** operator (1 − cosine similarity), so smaller is closer. The operator must match the index's operator class or the index won't be used.

\`\`\`sql
SET hnsw.ef_search = 100;   -- default 40; higher = better recall, slower

SELECT id, body, 1 - (embedding <=> $1) AS similarity
FROM docs
ORDER BY embedding <=> $1
LIMIT 5;
\`\`\`

\`$1\` is the query embedding, produced by the **same model** that embedded the documents. Other operators: \`<->\` for L2 distance (\`vector_l2_ops\`) and \`<#>\` for negative inner product (\`vector_ip_ops\`).

Check the plan with \`EXPLAIN\`: you want \`Index Scan using docs_embedding_hnsw\`. If you add \`WHERE tenant_id = 42\`, the HNSW scan returns its candidates and the filter is applied afterwards, so a selective filter can return fewer than 5 rows; recent pgvector versions add iterative index scans to mitigate this.`,
  },

  scenario: {
    title: "Search quality dropped after a 'minor' upgrade",
    body: `A team upgraded to a newer embedding model for better quality. They switched the query path on Monday and started a background job to re-embed 4 million documents, expected to take two days. Search relevance collapsed immediately: results looked random.

**What happened:** queries were embedded with the new model but most stored vectors came from the old one. The two models produce vectors in unrelated spaces (here, even the same dimension), so similarity scores between them were meaningless. Nothing errored.

**The fix:** they rolled the query path back, wrote new embeddings into a separate column (\`embedding_v2\`) with its own index, and switched queries only once the backfill finished and an offline evaluation on a labelled query set confirmed the improvement. The model name and version are now stored alongside every vector.`,
  },

  misconceptions: [
    {
      myth: "Each dimension of an embedding represents a specific feature, like sentiment or topic.",
      reality:
        "Individual dimensions generally have no clean meaning. Information is spread across dimensions, and only distances and angles between vectors are meaningful.",
    },
    {
      myth: "Vectors from any two embedding models with the same dimension can be compared.",
      reality:
        "Each model defines its own vector space. Comparing vectors across models or model versions gives meaningless scores; re-embed everything when you switch.",
    },
    {
      myth: "A vector index returns the exact nearest neighbours.",
      reality:
        "ANN indexes like HNSW and IVF are approximate: they trade some recall for speed, tunable with parameters like `ef_search` or the number of probed lists.",
    },
  ],

  questions: [
    {
      id: "embeddings-and-vector-search-q1",
      type: "mcq",
      conceptId: "embedding-cosine-similarity",
      prompt: "Your embedding model returns unit-length vectors. Which statement is true?",
      options: [
        {
          text: "Cosine similarity is meaningless, so you must use Euclidean distance.",
          explanation:
            "Cosine similarity works for any non-zero vectors; normalisation just makes it cheaper to compute.",
        },
        {
          text: "Dot product, cosine similarity and Euclidean distance all produce different rankings.",
          explanation:
            "On unit vectors, Euclidean distance is a monotonic function of the dot product, so all three rank identically.",
        },
        {
          text: "You must re-normalise vectors after every query.",
          explanation:
            "Stored vectors don't change between queries; normalisation is done once when embedding.",
        },
        {
          text: "Dot product equals cosine similarity, so you can use the cheaper dot product.",
          explanation:
            "Correct. With |a| = |b| = 1, cosine(a, b) = a · b.",
        },
      ],
      answer: 3,
    },
    {
      id: "embeddings-and-vector-search-q2",
      type: "truefalse",
      conceptId: "vector-ann-hnsw",
      prompt: "Increasing HNSW's `ef_search` generally increases recall and query latency.",
      answer: true,
      explanation:
        "True. A larger candidate beam explores more of the graph, finding more true neighbours at the cost of more distance computations per query.",
    },
    {
      id: "embeddings-and-vector-search-q3",
      type: "scenario",
      conceptId: "embedding-vectors",
      prompt:
        "Users search internal docs for exact error codes like `ERR_4012`. Pure vector search often returns pages about *other* error codes. What's the best fix?",
      options: [
        {
          text: "Increase the embedding dimension.",
          explanation:
            "Dimension is fixed by the model; and the core issue is that embeddings capture semantic similarity, not exact token matches.",
        },
        {
          text: "Add keyword search (e.g. BM25 or full-text) and merge it with vector results (hybrid search).",
          explanation:
            "Correct. Keyword search excels at exact identifiers; fusing it with vector search keeps semantic matching for natural-language queries.",
        },
        {
          text: "Lower `ef_search` so results are more focused.",
          explanation:
            "Lower `ef_search` reduces recall; it doesn't make the embedding distinguish error codes.",
        },
        {
          text: "Switch from cosine to Euclidean distance.",
          explanation:
            "For normalised vectors the ranking is the same; the metric isn't the problem.",
        },
      ],
      answer: 1,
    },
    {
      id: "embeddings-and-vector-search-q4",
      type: "short",
      conceptId: "vector-ann-hnsw",
      prompt: "Explain at a high level how an HNSW index finds nearest neighbours quickly.",
      reference:
        "HNSW builds a layered graph in which each vector links to nearby vectors; upper layers are sparse with long-range links and the bottom layer contains every vector. A search starts at the top layer, greedily moves towards the query, then descends and refines with a candidate list at each lower layer. It visits only a small fraction of vectors, so it is fast but approximate.",
      keyPoints: [
        "Proximity graph with multiple layers",
        "Greedy search from sparse top layer down",
        "Visits a small fraction of nodes",
        "Approximate: trades recall for speed",
      ],
    },
  ],

  takeaways: [
    "An embedding maps input to a vector where closeness approximates semantic similarity, according to that specific model.",
    "Never compare vectors from different embedding models or versions; re-embed when you switch.",
    "For normalised vectors, cosine similarity equals dot product; match the index's metric to the model's.",
    "ANN indexes like HNSW trade a little recall for large speedups; tune with `ef_search` and test filtered queries.",
    "Embeddings are weak at exact identifiers; hybrid keyword plus vector search covers both.",
  ],
};
