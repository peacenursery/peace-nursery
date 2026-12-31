import { cn } from "@/lib/utils";

/** Where the order is, as a bar with a word under each part. */
export function OrderSteps({ labels, done, dark = false }: { labels: string[]; done: number; dark?: boolean }) {
  return (
    <ol className="flex gap-1" aria-label={`Step ${done} of ${labels.length}: ${labels[done - 1]}`}>
      {labels.map((label, i) => (
        <li key={label} aria-current={i === done - 1 ? "step" : undefined} className="min-w-0 flex-1">
          <span aria-hidden className={cn("block h-1.5 rounded-full", i < done ? "bg-pn-marigold" : dark ? "bg-white/25" : "bg-pn-neutral-300")} />
          <span className={cn("mt-1.5 block text-xs", dark ? "text-pn-green-100" : "text-pn-neutral-700", i === done - 1 && "font-bold")}>{label}</span>
        </li>
      ))}
    </ol>
  );
}

/** The 4-digit code, big enough to read out at the door. */
export function CodeDigits({ code, large = false }: { code: string; large?: boolean }) {
  return (
    <span className="flex shrink-0 gap-1.5">
      <span className="sr-only">{code.split("").join(" ")}</span>
      {code.split("").map((n, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            "flex items-center justify-center rounded-[0.625rem] bg-white font-extrabold text-pn-charcoal tabular-nums",
            large ? "h-12 w-10 text-[1.625rem]" : "h-10 w-[2.125rem] text-xl"
          )}
        >
          {n}
        </span>
      ))}
    </span>
  );
}
