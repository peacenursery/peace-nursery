"use client";

import { Minus, Plus } from "lucide-react";

export function QuantityStepper({
  value,
  max,
  min = 1,
  disabled = false,
  onChange,
}: {
  value: number;
  max: number;
  min?: number;
  disabled?: boolean;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex shrink-0 items-center rounded-lg border border-border bg-pn-ivory">
      <button
        type="button"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label="Reduce quantity"
        className="flex size-11 items-center justify-center rounded-l-lg transition-colors hover:bg-pn-sage-100 disabled:opacity-40"
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <span
        aria-live="polite"
        className="w-9 text-center text-sm font-medium tabular-nums"
      >
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label="Increase quantity"
        className="flex size-11 items-center justify-center rounded-r-lg transition-colors hover:bg-pn-sage-100 disabled:opacity-40"
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
