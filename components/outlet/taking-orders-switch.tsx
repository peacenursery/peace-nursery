"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { setOutletPause } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";
import { cn } from "@/lib/utils";

const until = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });

const PAUSES = [
  { hours: 1, label: "For an hour" },
  { hours: 4, label: "For 4 hours" },
  { hours: "tomorrow" as const, label: "Until tomorrow morning" },
  { hours: 24 * 30, label: "Until I switch back" },
];

/**
 * The shop's "open for orders" switch, in the top bar. Paused, new
 * orders and ones still waiting for an answer go to other nurseries; orders
 * already accepted carry on. It switches itself back on when the time runs out.
 */
export function TakingOrdersSwitch({
  slug,
  pausedUntil,
}: {
  slug: string;
  pausedUntil: Date | null;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();

  function set(hours: number | "tomorrow" | null) {
    start(async () => {
      try {
        const { rerouted } = await setOutletPause(slug, hours === null ? null : { hours });
        toast.success(hours === null ? "Taking orders again" : "Paused: new orders go to other nurseries", {
          description: rerouted
            ? `${rerouted} waiting order${rerouted === 1 ? "" : "s"} sent to other nurseries`
            : undefined,
        });
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not change it"));
      }
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={pending}
        className={cn(
          "inline-flex h-11 items-center gap-2.5 rounded-2xl px-3 text-sm font-bold whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-primary/30 disabled:opacity-60",
          pausedUntil ? "bg-pn-warning-tint text-pn-warning-ink" : "bg-pn-green-100 text-pn-green-700"
        )}
      >
        <span aria-hidden className={cn("relative h-5 w-9 rounded-full", pausedUntil ? "bg-pn-warning-ink/50" : "bg-pn-green-700")}>
          <span className={cn("absolute top-0.5 size-4 rounded-full bg-pn-neutral-0", pausedUntil ? "left-0.5" : "right-0.5")} />
        </span>
        {pausedUntil ? "Paused" : <span>Taking<span className="max-sm:hidden"> orders</span></span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <p className="px-2 py-1.5 text-xs text-muted-foreground">
          {pausedUntil
            ? isLongPause(pausedUntil)
              ? "Paused until you switch back. New orders go to other nurseries."
              : `Paused until ${until.format(pausedUntil)}. New orders go to other nurseries.`
            : "Pause new orders. They go to other nurseries meanwhile."}
        </p>
        {pausedUntil && (
          <DropdownMenuItem className="min-h-11 font-semibold" onClick={() => set(null)}>
            Take orders again
          </DropdownMenuItem>
        )}
        {PAUSES.map((p) => (
          <DropdownMenuItem key={p.label} className="min-h-11" onClick={() => set(p.hours)}>
            {p.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** A pause of more than a week reads as "until I switch back", with no date. */
function isLongPause(until: Date) {
  return until.getTime() - Date.now() > 7 * 86_400_000;
}
