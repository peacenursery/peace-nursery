"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

const sizeMap = {
  sm: "size-4",
  md: "size-5",
  lg: "size-7",
};

interface StarRatingProps {
  value: number;
  onChange?: (value: number) => void;
  readonly?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

/**
 * Stars are Marigold, not Tailwind's amber — amber-400 is a near-miss for the
 * brand accent and the palette has no room for a second warm yellow
 * (Guide §31).
 *
 * A read-only rating renders as text plus decorative icons, not as a row of
 * disabled buttons: a rating that is only being displayed is not a control,
 * and five "1 star"/"2 stars" labels in the accessibility tree read as five
 * broken buttons.
 */
export function StarRating({
  value,
  onChange,
  readonly = false,
  size = "md",
  className,
}: StarRatingProps) {
  const interactive = !readonly && !!onChange;

  if (!interactive) {
    return (
      <span className={cn("inline-flex items-center gap-0.5", className)}>
        <span className="sr-only">Rated {value} out of 5</span>
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            aria-hidden
            className={cn(
              sizeMap[size],
              star <= value
                ? "fill-pn-marigold text-pn-marigold"
                : "fill-none text-pn-neutral-400"
            )}
          />
        ))}
      </span>
    );
  }

  return (
    <div
      className={cn("-ml-2 flex gap-1", className)}
      role="radiogroup"
      aria-label="Rating"
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          aria-checked={star === value}
          onClick={() => onChange?.(star)}
          className="flex size-11 items-center justify-center rounded-md transition-colors hover:bg-pn-sage-100"
          aria-label={`${star} star${star > 1 ? "s" : ""}`}
        >
          <Star
            className={cn(
              sizeMap[size],
              star <= value
                ? "fill-pn-marigold text-pn-marigold"
                : "fill-none text-pn-neutral-400"
            )}
          />
        </button>
      ))}
    </div>
  );
}
