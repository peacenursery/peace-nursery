import { Fragment } from "react";

/**
 * CMS headings mark their green words with *stars*: "Your corner, but
 * *quieter and greener*." Weight and colour carry the emphasis; never a
 * gradient. Text without stars renders as it is.
 */
export function Emphasis({ text, className = "text-pn-green-600" }: { text: string; className?: string }) {
  const parts = text.split(/\*([^*]+)\*/);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className={className}>
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  );
}

/** The same text with its stars removed, for titles, alt text and metadata. */
export const plain = (text: string) => text.replace(/\*([^*]+)\*/g, "$1");
