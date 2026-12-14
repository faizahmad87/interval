import { Fragment, type ReactNode } from "react";

/**
 * Renders the tiny inline Markdown subset used in questions and takeaways:
 * `code`, **bold**, *italic*. No HTML injection: everything is React text.
 */
export function InlineMd({ text }: { text: string }): ReactNode {
  const parts: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(<Fragment key={i++}>{text.slice(last, m.index)}</Fragment>);
    const tok = m[0];
    if (tok.startsWith("`")) parts.push(<code key={i++} className="ic">{tok.slice(1, -1)}</code>);
    else if (tok.startsWith("**")) parts.push(<strong key={i++} className="font-semibold">{tok.slice(2, -2)}</strong>);
    else parts.push(<em key={i++}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) parts.push(<Fragment key={i++}>{text.slice(last)}</Fragment>);
  return <>{parts}</>;
}
