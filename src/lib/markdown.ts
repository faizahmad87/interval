import "server-only";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import rehypeShikiFromHighlighter from "@shikijs/rehype/core";
import { createHighlighter, type Highlighter } from "shiki";
import type { Element, Root, Text } from "hast";
import { visit } from "unist-util-visit";

const LANGS = [
  "sql", "ts", "tsx", "js", "javascript", "typescript", "json", "python", "go", "bash", "shell",
  "http", "text", "yaml", "c", "java", "rust", "diff", "ini", "nginx", "dockerfile", "html", "css",
];

let highlighter: Promise<Highlighter> | undefined;
const getHighlighter = () =>
  (highlighter ??= createHighlighter({ themes: ["github-light", "github-dark"], langs: LANGS }));

/** Turn ```mermaid blocks into placeholders the client hydrates lazily. */
function rehypeMermaid() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element, i, parent) => {
      if (node.tagName !== "pre" || !parent || i === undefined) return;
      const code = node.children[0] as Element | undefined;
      const cls = code?.properties?.className;
      if (!code || !Array.isArray(cls) || !cls.includes("language-mermaid")) return;
      const source = (code.children[0] as Text | undefined)?.value ?? "";
      parent.children[i] = {
        type: "element",
        tagName: "figure",
        properties: { className: ["mermaid-figure"], dataMermaid: source },
        children: [
          { type: "element", tagName: "pre", properties: { className: ["mermaid-source"] }, children: [{ type: "text", value: source }] },
        ],
      };
    });
  };
}

/** Wrap tables so they scroll horizontally on narrow screens instead of the page. */
function rehypeTableWrap() {
  return (tree: Root) => {
    visit(tree, "element", (node: Element, i, parent) => {
      if (node.tagName !== "table" || !parent || i === undefined) return;
      if ((parent as Element).properties?.className?.toString().includes("table-wrap")) return;
      parent.children[i] = { type: "element", tagName: "div", properties: { className: ["table-wrap"] }, children: [node] };
    });
  };
}

/** Render a Markdown string to HTML at build time. */
export async function renderMarkdown(md: string): Promise<string> {
  const hl = await getHighlighter();
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeMermaid)
    .use(rehypeTableWrap)
    .use(rehypeShikiFromHighlighter, hl, {
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
      fallbackLanguage: "text",
    })
    .use(rehypeStringify)
    .process(md);
  return String(file);
}
