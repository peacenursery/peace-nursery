import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Emphasis } from "@/components/customer/emphasis";

/**
 * The one section heading on the customer site.
 *
 * Nothing sits above the title (DESIGN.md, "Bare Heading"). `eyebrow` is
 * accepted but no longer drawn: a tracked-out label above every band read as
 * chrome rather than information. The marigold rule that later stood in for
 * it went too — Marigold is kept for the delivery-promise chip and stars.
 * Put the facet in the title, with *stars* around a green word.
 *
 * Sizes are not passed in. Callers were writing `text-3xl md:text-4xl`,
 * `text-4xl md:text-5xl` and bare `h2` for the same rank of heading, which is
 * why five section titles on the homepage were five different sizes. The tag
 * carries the size now, and `level` picks the tag.
 */
export function SectionHeading({
  title,
  description,
  action,
  align = "start",
  /** 1 when this heading is the page's title. Every page needs exactly one. */
  level = 2,
  className,
}: {
  /** Retired: accepted so older callers compile, never rendered. */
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
        className="size-4"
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
          {/* Nothing above the title: no eyebrow, no rule (DESIGN.md). The
              heading carries its own weight, with a green emphasis word. */}
          <Heading
            className={cn(
              "mt-0",
              // An h1 that is not the hero still sits at section rank, so it
              // takes the h2 size rather than the display size.
              level === 1 && "text-[length:var(--pn-text-h2)] leading-[1.14]"
            )}
          >
            {typeof title === "string" ? <Emphasis text={title} /> : title}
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
