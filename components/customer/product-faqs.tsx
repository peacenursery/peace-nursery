import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IllustrationWateringCan } from "@/components/shared/illustrations";

export type Faq = { question: string; answer: string };

/**
 * Parses the Product.faqs Json column into something safe to render.
 *
 * The column is Json, so anything could be in it — an older shape, a hand-run
 * SQL update, a half-written array. Rows that are not a `{question, answer}`
 * pair of non-empty strings are dropped rather than rendered as "undefined",
 * which is the failure mode a customer would actually see.
 */
export function parseFaqs(value: unknown): Faq[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const { question, answer } = entry as Record<string, unknown>;
    if (typeof question !== "string" || typeof answer !== "string") return [];
    if (!question.trim() || !answer.trim()) return [];
    return [{ question: question.trim(), answer: answer.trim() }];
  });
}

/**
 * Per-product FAQs, plus the standing offer of a human.
 *
 * Native `<details>` rather than a JS accordion: it is keyboard accessible
 * and findable by the browser's own in-page search for free, and an FAQ that
 * cannot be found with Ctrl+F is half an FAQ.
 */
export function ProductFaqs({ faqs }: { faqs: Faq[] }) {
  if (faqs.length === 0) return null;

  return (
    <section className="pn-section pn-container">
      <div className="grid gap-10 md:grid-cols-[0.8fr_1.2fr] md:gap-14">
        {/* The panel is the emotional half and the list is the useful half,
            side by side — an FAQ stacked under a full-width headline pushes
            the first question below the fold on a laptop. */}
        <div className="pn-panel pn-band-pine relative flex flex-col justify-end overflow-hidden p-7 md:p-8">
          <span aria-hidden className="pn-sun -top-14 -right-10 size-44 opacity-90" />
          <IllustrationWateringCan className="relative size-20" />
          <p className="pn-editorial relative mt-6 text-[length:var(--pn-text-h3)] leading-tight">
            Bindass poochho.
          </p>
          <p className="relative mt-3 text-sm text-muted-foreground">
            Anything not answered here, a real person at the nursery will
            answer. No bots, no ticket number.
          </p>
          <Button variant="secondary" size="lg" className="relative mt-6 self-start" asChild>
            <Link href="/services/diagnosis">Ask Dr. Green</Link>
          </Button>
        </div>

        <div>
          <h2>FAQs</h2>

          <div className="mt-6 divide-y divide-border border-y border-border">
            {faqs.map((faq) => (
              <details key={faq.question} className="group">
                <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-[0.9375rem] font-semibold">
                  {faq.question}
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                </summary>
                <p className="pn-prose pb-5 text-sm text-muted-foreground">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
