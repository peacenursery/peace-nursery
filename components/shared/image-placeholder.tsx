import { LeafMark } from "@/components/shared/leaf-mark";
import { cn } from "@/lib/utils";

/**
 * Where a real photograph belongs and none exists yet.
 *
 * Customers see this, so it is a quiet leaf mark on sage with no instructions
 * about the missing shot. A different plant's photo is not an acceptable fill
 * (PRODUCT.md, Evidence on Hand).
 *
 * Fills its parent; the caller sets the shape and aspect ratio.
 */
export function ImagePlaceholder({
  label,
  compact = false,
  tone = "light",
  className,
}: {
  /** The shot that goes here, e.g. "Hero photo". */
  label: string;
  /** Smaller mark, for thumbnails. */
  compact?: boolean;
  tone?: "light" | "dark";
  className?: string;
}) {
  const dark = tone === "dark";

  return (
    <span
      role="img"
      aria-label={`${label} coming soon`}
      className={cn(
        "relative flex h-full w-full items-center justify-center",
        dark ? "bg-pn-neutral-0/8" : "bg-pn-sage-100",
        className
      )}
    >
      <LeafMark
        className={cn(compact ? "size-6" : "size-14", dark ? "text-pn-cream/70" : "text-pn-green-700/45")}
        strokeWidth={1.25}
      />
    </span>
  );
}
