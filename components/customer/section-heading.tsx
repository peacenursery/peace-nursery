import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Eyebrow + heading + optional trailing link.
 *
 * The eyebrow uses the logo's own wide-tracked caps, so the smallest type in a
 * section is still doing brand work. Fraunces stays on the heading only
 * (Guide §3).
 */
export function SectionHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="max-w-xl">
        {/* Green-700, not Sage: at 11px the eyebrow is small text, and
            Sage-700 reaches only 4.11:1 on Cream. */}
        <p className="pn-eyebrow text-pn-green-700">{eyebrow}</p>
        <h2 className="mt-3">{title}</h2>
        {description && (
          <p className="mt-3 text-muted-foreground">{description}</p>
        )}
      </div>

      {action && (
        <Link
          href={action.href}
          className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary"
        >
          {action.label}
          <ArrowRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        </Link>
      )}
    </div>
  );
}
