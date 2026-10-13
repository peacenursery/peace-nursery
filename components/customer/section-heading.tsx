import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The one section heading on the customer site.
 *
 * Two things changed here and both were about repetition.
 *
 * `eyebrow` is now optional. It used to be required, so every band on the
 * homepage opened with a tracked-out caps label — six of them down one page,
 * which reads as chrome rather than information. An eyebrow earns its place
 * when it names a facet the title cannot ("Quick delivery", "Under ₹500");
 * it does not when it is a mood ("Start somewhere", "No small print").
 *
 * The marigold rule replaces it as the constant. It is the logo's sun cropped
 * to a bar, it costs no words, and it does the colour-budget work the eyebrow
 * was pretending to do (Guide §6) — Marigold cannot be ink on Cream at
 * 1.78:1, so a surface is the only honest way to spend it.
 *
 * Sizes are not passed in. Callers were writing `text-3xl md:text-4xl`,
 * `text-4xl md:text-5xl` and bare `h2` for the same rank of heading, which is
 * why five section titles on the homepage were five different sizes. The tag
 * carries the size now, and `level` picks the tag.
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
  align = "start",
  /** 1 when this heading is the page's title. Every page needs exactly one. */
  level = 2,
  className,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  description?: string;
  action?: { href: string; label: string };
  align?: "start" | "center";
  level?: 1 | 2;
  className?: string;
}) {
  const Heading = level === 1 ? "h1" : "h2";
  const centered = align === "center";

  const link = action && (
    <Link
      href={action.href}
      className="group inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-primary"
    >
      <span className="pn-underline-accent pb-0.5">{action.label}</span>
      <ArrowRight
        className="size-4 transition-transform group-hover:translate-x-0.5"
        aria-hidden
      />
    </Link>
  );

  return (
    <div className={cn(centered && "text-center", className)}>
      {/* The action sits on the TITLE's row, not at the foot of the whole
          block. With `items-end` on a wrapper that also held the standfirst,
          the link dropped to the bottom of the description — so it landed at
          a different height in every section depending on how long that
          description happened to be, and on whether there was one at all.
          Splitting the rows fixes the alignment at its cause. */}
      <div
        className={cn(
          "flex flex-wrap items-end gap-x-8 gap-y-4",
          centered ? "flex-col items-center" : "justify-between"
        )}
      >
        <div
          className={cn(
            "pn-stack max-w-2xl",
            centered && "flex flex-col items-center"
          )}
        >
          {/* Rule OR eyebrow, never both. Two label devices stacked above one
              title is clutter, and a 40px marigold bar sitting 16px above
              11px tracked caps reads as a strikethrough rather than a mark.
              The eyebrow wins when there is one, because it carries a word;
              the rule is what stands in when there is nothing to say. */}
          {eyebrow ? (
            /* Green-700, not Sage: at 11px the eyebrow is small text, and
               Sage-700 reaches only 4.11:1 on Cream. */
            <p className="pn-eyebrow text-pn-green-700">{eyebrow}</p>
          ) : (
            <span className="pn-accent-rule" aria-hidden />
          )}

          <Heading
            className={cn(
              eyebrow ? "mt-3" : "mt-5",
              // An h1 that is not the hero still sits at section rank, so it
              // takes the h2 size rather than the display size.
              level === 1 && "text-[length:var(--pn-text-h2)] leading-[1.14]"
            )}
          >
            {title}
          </Heading>
        </div>

        {/* Desktop: on the title's row. Phones: after the description, so
            the link never splits a heading from its standfirst. */}
        {!centered && link && <div className="hidden md:block">{link}</div>}
      </div>

      {description && (
        <p className={cn("pn-lede pn-title-gap", centered && "mx-auto")}>
          {description}
        </p>
      )}

      {!centered && link && <div className="mt-3 md:hidden">{link}</div>}
      {centered && link && <div className="mt-6">{link}</div>}
    </div>
  );
}
