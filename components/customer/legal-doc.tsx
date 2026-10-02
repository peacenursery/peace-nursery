import Link from "next/link";
import type { ReactNode } from "react";

type LegalDocProps = {
  title: string;
  description: string;
  updated: string;
  /** The other legal page — shown in the footer cross-link. */
  related: { href: "/privacy" | "/terms"; label: string };
  children: ReactNode;
};

/**
 * Quiet chrome for Privacy and Terms. Plain English only (Guide §40) — these
 * pages carry refund, payment and data facts a customer may act on.
 */
export function LegalDoc({
  title,
  description,
  updated,
  related,
  children,
}: LegalDocProps) {
  return (
    <article className="pn-section">
      <div className="pn-container max-w-3xl">
        <p className="pn-eyebrow text-pn-green-700">Legal</p>
        <h1 className="mt-3">{title}</h1>
        <p className="mt-3 max-w-2xl text-muted-foreground">{description}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          Last updated {updated}
        </p>

        <div className="pn-prose mt-10 space-y-8 text-[15px] text-foreground/90 [&_h2]:mt-0 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-foreground [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_a]:text-pn-green-700 [&_a]:underline [&_a]:underline-offset-2 [&_a]:hover:text-pn-green-800">
          {children}
        </div>

        <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">
          Also see{" "}
          <Link
            href={related.href}
            className="text-pn-green-700 underline underline-offset-2"
          >
            {related.label}
          </Link>
          .
        </p>
      </div>
    </article>
  );
}

type SectionProps = {
  id: string;
  title: string;
  children: ReactNode;
};

export function LegalSection({ id, title, children }: SectionProps) {
  return (
    <section id={id} className="scroll-mt-24 space-y-3">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
