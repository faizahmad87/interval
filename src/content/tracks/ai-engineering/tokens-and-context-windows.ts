import type { Lesson } from "../../types";

export const tokensAndContextWindows: Lesson = {
  id: "tokens-and-context-windows",
  title: "Tokens and context windows",
  summary:
    "Models read and write tokens, not words; how tokenization works, why the context window is a hard budget, and how token counts drive cost and latency.",
  minutes: 5,
  level: "foundation",
  tags: [
    "tokens",
    "tokenizer",
    "tokenization",
    "bpe",
    "byte pair encoding",
    "subword",
    "context window",
    "context length",
    "kv cache",
    "prefill",
    "decode",
    "time to first token",
    "ttft",
    "lost in the middle",
    "llm cost",
  ],
  concepts: [
    {
      id: "llm-tokenization-bpe",
      name: "Subword tokenization (BPE)",
      summary: "Text is split into subword units from a fixed vocabulary learned by repeatedly merging frequent byte or character pairs.",
    },
    {
      id: "llm-context-window",
      name: "Context window",
      summary: "The maximum number of tokens, input and generated output combined, a model can attend to in one request.",
    },
    {
      id: "llm-token-cost-latency",
      name: "Token cost and latency",
      summary: "Input tokens drive prefill time and cost; output tokens are generated one at a time and dominate generation time.",
    },
  ],

  intro: `A language model never sees characters or words. A **tokenizer** first converts text into a sequence of integer **tokens** drawn from a fixed vocabulary, typically tens of thousands to a few hundred thousand entries. Common words are often a single token; rarer words, names, code identifiers and many non-English scripts get split into several pieces.

The **context window** is the maximum number of tokens the model can process in one request, counting your instructions, any documents, the conversation so far, *and* the tokens it generates. Today's windows range from tens of thousands to millions of tokens. Everything about an LLM call — what fits, what it costs, how long it takes — is measured in tokens.`,

  why: `Pricing, rate limits and latency are all per token, so a prompt that is twice as many tokens as you thought is a bill that's twice as large. Context limits are hard limits: exceed them and the request fails or your framework silently truncates something important.

Tokenization also explains odd model behaviour: difficulty counting letters in a word, inconsistent handling of numbers, and why the same text costs more in some languages than others.`,

  explanation: `### How subword tokenization works

Most modern LLMs use a variant of **byte pair encoding (BPE)** or a close relative (e.g. Unigram/SentencePiece). Training a BPE tokenizer looks like this:

1. Start with a base vocabulary of individual bytes (or characters).
2. Count every adjacent pair in a large training corpus.
3. Merge the most frequent pair into a new token and add it to the vocabulary.
4. Repeat until the vocabulary reaches the target size.

At inference time, text is split using those learned merges. Frequent sequences (\`the\`, \` function\`, \`ing\`) become single tokens; rare ones fall back to smaller pieces, down to raw bytes, so any input can be encoded. Many tokenizers fold a leading space into the token, so \`"hello"\` and \`" hello"\` are different tokens.

### Why token count ≠ word count

| Text | Typical behaviour |
| --- | --- |
| Common English prose | Roughly 3–4 characters per token, or about 0.75 words per token |
| Code | Identifiers, indentation and punctuation often split into many tokens |
| Numbers, UUIDs, hashes | Split into short chunks; a UUID can be 20+ tokens |
| Many non-Latin scripts | Often noticeably more tokens for the same meaning, because the tokenizer's training data was English-heavy |

These ratios vary by tokenizer, and different model families use different tokenizers, so **count with the tokenizer of the model you're calling** (most providers expose a library or a token-counting endpoint) rather than estimating from word counts.

Because the model sees \`strawberry\` as perhaps two or three tokens, not ten letters, tasks like "count the r's" are hard for it: the letters aren't directly visible in its input.

### The context window is a budget

\`\`\`text
context window = system prompt + tools/schemas + retrieved docs
               + conversation history + current message
               + generated output (up to max output tokens)
\`\`\`

APIs usually also cap output separately (a max output tokens setting, much smaller than the window). If input plus requested output exceeds the window, the API rejects the request, or a client library truncates older messages. Long-running chat or agent sessions must therefore **trim, summarise or retrieve** history rather than append forever.

### Cost and latency

Generation happens in two phases:

- **Prefill**: the model processes all input tokens, largely in parallel. Longer input means a longer wait for the first output token (*time to first token*).
- **Decode**: output tokens are produced **one at a time**, each depending on the previous ones. Total generation time grows roughly linearly with output length.

Providers typically price input and output tokens separately, with output tokens costing several times more. Many also offer cheaper rates for **cached** input prefixes, which rewards putting stable content (instructions, tool definitions) first and variable content last.

Under the hood, standard attention compute grows quadratically with sequence length, and the per-request memory for the key/value cache grows linearly. That is why very long contexts are slower and more expensive per request, even when they fit.

### Long context isn't perfect recall

Research such as "Lost in the Middle" (Liu et al., 2023) found that models used information at the **start and end** of a long context more reliably than information buried in the middle. Newer models have improved, but the practical advice holds: put the most important instructions and evidence where they're prominent, and don't assume that stuffing more documents in always helps.`,

  deepDives: [
    {
      title: "Why the KV cache makes long conversations expensive",
      body: `In a decoder-only transformer, each new token attends to every previous token. To avoid recomputing everything for each step, the server keeps a **key/value (KV) cache**: for every layer and every past token, the attention keys and values.

Its size per request is roughly:

\`\`\`text
2 (K and V) × layers × kv_heads × head_dim × tokens × bytes_per_value
\`\`\`

For a mid-sized model this lands in the range of tens to hundreds of kilobytes per token, so a request with hundreds of thousands of tokens can need many gigabytes of accelerator memory just for its cache. That memory can't serve other requests, which is one reason long-context requests cost more and why techniques like grouped-query attention (fewer KV heads) and prompt caching (reusing a stored KV cache for an identical prefix) exist.`,
    },
  ],

  example: {
    title: "Estimating the cost of a summarisation job",
    body: `You need to summarise 20,000 support tickets. Each ticket averages 1,500 English words, you use an 800-token instruction prompt, and you want summaries of about 150 words.

Using the rough 0.75 words/token rule:

\`\`\`text
ticket tokens   ≈ 1,500 / 0.75   = 2,000
input / request ≈ 2,000 + 800    = 2,800 tokens
output / request≈ 150 / 0.75     = 200 tokens

total input     = 20,000 × 2,800 = 56,000,000 tokens
total output    = 20,000 × 200   =  4,000,000 tokens
\`\`\`

With a *hypothetical* price of $1 per million input tokens and $5 per million output tokens:

\`\`\`text
input  56 M × $1 = $56
output  4 M × $5 = $20
total             ≈ $76
\`\`\`

Observations: input dominates cost here even though output is pricier per token. The 800-token instruction is 29% of every request; if the provider supports prompt caching for a shared prefix, it gets cheaper. If tickets contain logs, stack traces or non-English text, re-measure with the real tokenizer: the 0.75 ratio can be badly off.`,
  },

  scenario: {
    title: "The support bot that forgot its rules",
    body: `A support chatbot worked well in testing but, in long conversations, started ignoring its policy ("never promise refunds"). Some long sessions also failed outright with a context-length error.

**What happened:** the app appended every turn to the message list. The client library, on hitting the limit, dropped the *oldest* messages first, and the policy instructions had been sent as the first user message rather than the system prompt. In other sessions, a pasted log file pushed the request over the window entirely.

**The fix:** policy moved into the system prompt, which is never trimmed. History is now capped by a token budget: the last N turns verbatim plus a running summary of older ones. Pasted attachments are measured with the model's tokenizer and truncated or chunked before sending, and the app reserves a fixed output budget so the response always fits.`,
  },

  misconceptions: [
    {
      myth: "One token is one word.",
      reality:
        "Tokens are subword units. English prose averages roughly 0.75 words per token, and code, numbers and many non-English languages use considerably more tokens per word.",
    },
    {
      myth: "The context window only limits how much input you can send.",
      reality:
        "Generated output shares the same window. A request whose input nearly fills the window leaves little room for the answer.",
    },
    {
      myth: "If information is in the context window, the model will reliably use it.",
      reality:
        "Recall degrades with long, cluttered contexts, and information in the middle has been shown to be used less reliably than at the start or end.",
    },
  ],

  questions: [
    {
      id: "tokens-and-context-windows-q1",
      type: "mcq",
      conceptId: "llm-tokenization-bpe",
      prompt: "How does a BPE tokenizer build its vocabulary?",
      options: [
        {
          text: "It assigns one token to every word in a dictionary, plus an unknown-word token.",
          explanation:
            "That is word-level tokenization. BPE avoids an unknown token by falling back to smaller units down to bytes.",
        },
        {
          text: "It learns embeddings first, then clusters similar words into shared tokens.",
          explanation:
            "Tokenization is a separate, earlier step based on frequency statistics, not on embeddings.",
        },
        {
          text: "It repeatedly merges the most frequent adjacent pair of symbols in a training corpus until the vocabulary reaches a target size.",
          explanation:
            "Correct. Frequent sequences become single tokens; rare text decomposes into smaller pieces.",
        },
        {
          text: "It splits text into fixed four-character chunks.",
          explanation:
            "The 'about four characters per token' figure is an average for English, not a rule; token lengths vary widely.",
        },
      ],
      answer: 2,
    },
    {
      id: "tokens-and-context-windows-q2",
      type: "truefalse",
      conceptId: "llm-context-window",
      prompt: "The tokens a model generates in its response count against the same context window as the prompt.",
      answer: true,
      explanation:
        "True. The window covers the whole sequence the model attends to: input plus output. APIs also apply a separate, smaller cap on output tokens.",
    },
    {
      id: "tokens-and-context-windows-q3",
      type: "scenario",
      conceptId: "llm-token-cost-latency",
      prompt:
        "Users complain a feature feels slow. Each call sends ~3,000 input tokens and asks the model to return a 1,500-token JSON document, of which the UI uses three fields. What change most reduces latency?",
      options: [
        {
          text: "Shrink the input prompt from 3,000 to 2,000 tokens.",
          explanation:
            "This trims prefill time a little, but prefill is parallel and usually fast compared with generating 1,500 tokens sequentially.",
        },
        {
          text: "Ask only for the three fields needed, cutting output to well under 100 tokens.",
          explanation:
            "Correct. Output tokens are generated one at a time, so total time scales with output length. Cutting output is the biggest lever.",
        },
        {
          text: "Switch to a model with a larger context window.",
          explanation:
            "The request already fits; a bigger window doesn't make generation faster.",
        },
        {
          text: "Send the request twice in parallel and use whichever returns first.",
          explanation:
            "Hedging can trim tail latency but doubles cost and doesn't change the typical generation time.",
        },
      ],
      answer: 1,
    },
    {
      id: "tokens-and-context-windows-q4",
      type: "short",
      conceptId: "llm-tokenization-bpe",
      prompt: "Why might the same paragraph cost more tokens in one language than in another, or with one model than another?",
      reference:
        "Token counts depend on the tokenizer's learned vocabulary. Tokenizers trained mostly on English text have merged many English sequences into single tokens, while other scripts fall back to smaller pieces, sometimes individual bytes. Different model families also use different tokenizers and vocabulary sizes, so the same text produces different counts.",
      keyPoints: [
        "Vocabulary learned from training data frequency",
        "Under-represented languages split into more pieces",
        "Tokenizers differ between model families",
      ],
    },
  ],

  takeaways: [
    "Models process subword tokens; English prose averages roughly 0.75 words per token, and code and other languages often use more.",
    "The context window is a hard budget shared by instructions, history, documents and the generated output.",
    "Input length mainly affects time to first token; output length dominates total generation time.",
    "Count tokens with the target model's tokenizer, not word counts, when sizing prompts and costs.",
    "Long contexts are slower, costlier and not perfectly recalled; put key information where it is prominent.",
  ],
};
