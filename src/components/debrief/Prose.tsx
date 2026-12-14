import { Fragment, type ReactNode } from 'react';
import MathText from '@/components/shared/MathText';

/**
 * Walkthrough text: paragraphs, "- " and "1. " lists, **bold** and TeX math ($…$, $$…$$).
 * Text is never read as HTML; math goes through the app's own MathText.
 */

/** Split on ** outside math, so a product like $a**b$ or a bold formula stays intact. */
function inline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let bold = false;
  let start = 0;
  let index = 0;
  const flush = (end: number) => {
    const value = text.slice(start, end);
    if (!value) return;
    const node = <MathText key={parts.length}>{value}</MathText>;
    parts.push(bold ? <strong key={parts.length}>{node}</strong> : node);
  };
  while (index < text.length) {
    if (text[index] === '\\') {
      index += 2;
      continue;
    }
    if (text[index] === '$') {
      const fence = text.startsWith('$$', index) ? '$$' : '$';
      const end = text.indexOf(fence, index + fence.length);
      index = end < 0 ? text.length : end + fence.length;
      continue;
    }
    if (text.startsWith('**', index)) {
      flush(index);
      bold = !bold;
      index += 2;
      start = index;
      continue;
    }
    index += 1;
  }
  flush(text.length);
  return parts;
}

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'math'; source: string };

function blocks(source: string): Block[] {
  const out: Block[] = [];
  for (const chunk of source.trim().split(/\n\s*\n/)) {
    const lines = chunk
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    const joined = lines.join(' ');
    if (/^\$\$[\s\S]+\$\$$/.test(joined) && joined.indexOf('$$', 2) === joined.length - 2) {
      out.push({ kind: 'math', source: joined });
    } else if (lines.every((line) => /^[-*] /.test(line))) {
      out.push({ kind: 'ul', items: lines.map((line) => line.slice(2)) });
    } else if (lines.every((line) => /^\d+[.)] /.test(line))) {
      out.push({ kind: 'ol', items: lines.map((line) => line.replace(/^\d+[.)] /, '')) });
    } else {
      out.push({ kind: 'p', lines });
    }
  }
  return out;
}

export default function Prose({
  children,
  inline: asInline = false
}: {
  children: string;
  inline?: boolean;
}) {
  if (asInline) return <>{inline(children)}</>;
  return (
    <div className="debrief-prose">
      {blocks(children).map((block, index) => {
        if (block.kind === 'math') {
          return (
            <div key={index} className="debrief-prose__math">
              <MathText>{block.source}</MathText>
            </div>
          );
        }
        if (block.kind === 'p') {
          return (
            <p key={index}>
              {block.lines.map((line, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {inline(line)}
                </Fragment>
              ))}
            </p>
          );
        }
        const List = block.kind;
        return (
          <List key={index}>
            {block.items.map((item, i) => (
              <li key={i}>{inline(item)}</li>
            ))}
          </List>
        );
      })}
    </div>
  );
}
