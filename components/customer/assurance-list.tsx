import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Promises the business already keeps. Said at the moment money changes
 * hands — the buy panel, the cart summary, the pay button — because that is
 * when the doubt forms. Add a line here only once the policy behind it exists.
 */
export const ASSURANCES = {
  healthy: "Arrives healthy, or we replace it",
  care: "Free care help from Dr. Green",
  reminders: "Watering reminders in My Plants",
  payment: "Payment handled by Cashfree",
} as const;

export function AssuranceList({
  lines,
  className,
}: {
  lines: React.ReactNode[];
  className?: string;
}) {
  return (
    <ul className={cn("space-y-2 text-sm", className)}>
      {lines.map((line, i) => (
        <li key={i} className="flex items-center gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
          {line}
        </li>
      ))}
    </ul>
  );
}
