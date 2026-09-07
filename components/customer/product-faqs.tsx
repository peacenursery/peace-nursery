import Link from "next/link";
import { ChevronDown } from "lucide-react";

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
    <section className="pn-container py-14 md:py-20">
      <div className="mx-auto max-w-3xl">
        <h2 className="pn-editorial text-3xl md:text-4xl">FAQs</h2>

        <div className="mt-8 divide-y divide-border border-y border-border">
          {faqs.map((faq) => (
            <details key={faq.question} className="group py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
                {faq.question}
                <ChevronDown
                  className="size-4 shrink-0 text-pn-neutral-600 transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="mt-3 max-w-prose text-sm leading-relaxed text-pn-neutral-700">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>

        <div className="mt-10 rounded-3xl bg-pn-green-600 px-6 py-10 text-center text-pn-neutral-0">
          <h3 className="pn-editorial text-2xl leading-tight md:text-3xl">
            Stuck with plant care?
            <br />
            We are here to help.
          </h3>
          <Link
            href="/services/diagnosis"
            className="mt-6 inline-flex min-h-11 items-center rounded-full bg-pn-forest-pine px-6 text-sm font-medium transition-colors hover:bg-pn-green-900"
          >
            Ask Dr. Green
          </Link>
        </div>
      </div>
    </section>
  );
}
