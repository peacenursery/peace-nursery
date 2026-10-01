import { ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Where a real photograph belongs and none exists yet.
 *
 * Deliberately reads as a slot, not as a design: a framed box, an image mark
 * and the name of the shot that goes here, so whoever runs the catalogue can
 * see at a glance which photo to commission. Stock imagery of someone else's
 * plants is not an acceptable fill (PRODUCT.md, Evidence on Hand).
 *
 * Fills its parent; the caller sets the shape and aspect ratio.
 */
export function ImagePlaceholder({
  label,
  hint,
  compact = false,
  tone = "light",
  className,
}: {
  /** The shot that goes here, e.g. "Hero photo". */
  label: string;
  /** What the photo should show, in a few words. Hidden in compact mode. */
  hint?: string;
  /** Icon only, for thumbnails too small to hold a line of text. */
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
        "relative flex h-full w-full flex-col items-center justify-center gap-2 text-center",
        dark ? "bg-pn-neutral-0/8 text-pn-cream" : "bg-pn-sage-100 text-pn-green-800",
        compact ? "p-1" : "p-5",
        className
      )}
    >
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute border-[1.5px] border-dashed",
          compact ? "inset-1 rounded-[inherit]" : "inset-3 rounded-[calc(var(--pn-r-inset)*0.75)]",
          dark ? "border-pn-cream/30" : "border-pn-green-700/25"
        )}
      />
      <span
        aria-hidden
        className={cn(
          "relative flex items-center justify-center rounded-full",
          compact ? "size-7" : "size-12",
          dark ? "bg-pn-neutral-0/12" : "bg-pn-ivory shadow-pn-xs"
        )}
      >
        <ImageIcon
          className={cn(compact ? "size-3.5" : "size-5", dark ? "text-pn-cream" : "text-pn-green-700")}
          strokeWidth={1.75}
        />
      </span>
      {!compact && (
        <span aria-hidden className="relative max-w-[24ch]">
          <span className="block text-xs font-semibold">{label}</span>
          {hint && (
            <span className={cn("mt-0.5 block text-[0.6875rem] leading-snug", dark ? "text-pn-cream/75" : "text-pn-green-800/70")}>
              {hint}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
