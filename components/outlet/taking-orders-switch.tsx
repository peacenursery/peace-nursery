"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PauseCircle, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { setOutletPause } from "@/lib/actions/outlet";
import { errorText } from "@/lib/user-error";

const until = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", day: "numeric", month: "short" });

const PAUSES = [
  { hours: 1, label: "For an hour" },
  { hours: 4, label: "For 4 hours" },
  { hours: "tomorrow" as const, label: "Until tomorrow morning" },
  { hours: 24 * 30, label: "Until I switch back" },
];

/**
 * The shop's "open for orders" switch, in the Today header. Paused, new
 * orders and ones still waiting for an answer go to other nurseries; orders
 * already accepted carry on. It switches itself back on when the time runs out.
 */
export function TakingOrdersSwitch({
  slug,
  pausedUntil,
  reason,
}: {
  slug: string;
  pausedUntil: Date | null;
  reason: string | null;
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

  if (pausedUntil) {
    const forever = isLongPause(pausedUntil);
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-pn-warning-tint px-3 py-1 text-sm font-medium text-pn-warning-ink">
          <PauseCircle className="size-4" aria-hidden />
          Paused{forever ? "" : ` until ${until.format(pausedUntil)}`}
          {reason ? ` · ${reason}` : ""}
        </span>
        <Button size="sm" disabled={pending} onClick={() => set(null)}>
          {pending ? <ButtonSpinner pending /> : <PlayCircle data-icon="inline-start" />}
          Take orders again
        </Button>
      </div>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" disabled={pending} />}>
        {pending ? <ButtonSpinner pending /> : <span aria-hidden className="size-2 rounded-full bg-pn-green-600" />}
        Taking orders
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <p className="px-2 py-1.5 text-xs text-muted-foreground">Pause new orders</p>
        {PAUSES.map((p) => (
          <DropdownMenuItem key={p.label} onClick={() => set(p.hours)}>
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
