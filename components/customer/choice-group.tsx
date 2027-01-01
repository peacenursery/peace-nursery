"use client";

import { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type Choice = { value: string; label: string; hint?: string };

/**
 * A short list of options laid out in the open, instead of a dropdown that
 * makes the customer click, scroll and read to learn what the choices even
 * are. Use it for anything under about eight options.
 *
 * A real radiogroup: arrow keys move, `aria-checked` announces, and the
 * selected option carries a check as well as a colour (Guide §27).
 */
export function ChoiceGroup({
  label,
  options,
  value,
  onChange,
  layout = "chips",
  className,
  required,
}: {
  label: string;
  options: Choice[];
  value: string;
  onChange: (value: string) => void;
  /** `cards` gives each option room for its hint; `chips` wraps tightly. */
  layout?: "chips" | "cards";
  className?: string;
  required?: boolean;
}) {
  const labelId = useId();
  const current = options.findIndex((o) => o.value === value);

  function move(from: number, delta: number) {
    const next = options[(from + delta + options.length) % options.length];
    if (next) onChange(next.value);
  }

  return (
    <div className={className}>
      <p id={labelId} className="text-sm font-medium">
        {label}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-required={required}
        className={cn(
          "mt-2",
          layout === "cards" ? "grid gap-2 sm:grid-cols-3" : "flex flex-wrap gap-2"
        )}
      >
        {options.map((option, i) => {
          const checked = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={checked}
              // With nothing chosen yet, the first option takes the tab stop.
              tabIndex={checked || (current === -1 && i === 0) ? 0 : -1}
              onClick={() => onChange(option.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                  e.preventDefault();
                  move(i, 1);
                } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                  e.preventDefault();
                  move(i, -1);
                }
              }}
              className={cn(
                "relative border text-left text-sm transition-[border-color,background-color,transform] duration-200 ",
                layout === "cards"
                  ? "flex min-h-16 flex-col justify-center rounded-inset py-2.5 pr-8 pl-3"
                  : "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4",
                checked
                  ? "border-primary bg-pn-green-50 font-semibold text-primary"
                  : "border-border bg-pn-ivory hover:border-pn-sage-400"
              )}
            >
              {layout === "chips" && checked && (
                <Check className="-ml-1 size-4" strokeWidth={2.5} aria-hidden />
              )}
              <span>{option.label}</span>
              {layout === "cards" && option.hint && (
                <span className="mt-0.5 text-xs font-normal text-muted-foreground">
                  {option.hint}
                </span>
              )}
              {layout === "cards" && checked && (
                <span className="absolute top-2.5 right-2.5 flex size-4.5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="size-3" strokeWidth={3} aria-hidden />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
