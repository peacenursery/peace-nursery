"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SideSheet } from "@/components/shared/side-sheet";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { advanceOutletDelivery, handOverOutletPickup, refundOutletPickup } from "@/lib/actions/outlet-orders";
import { errorText } from "@/lib/user-error";

/**
 * A pickup's whole life at the shop: mark it ready, hand it over against the
 * customer's code, or refund it if it can't be handed over.
 */
export function PickupActions({
  slug,
  deliveryId,
  orderNumber,
  status,
  canUpdate,
  canRefund,
  compact = false,
}: {
  slug: string;
  deliveryId: string;
  orderNumber?: string;
  status: string;
  canUpdate: boolean;
  canRefund: boolean;
  /** On a card: the next step only, filling its width. */
  compact?: boolean;
}) {
  const [open, setOpen] = useState<"hand" | "refund" | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!canUpdate || !["ACCEPTED", "PREPARING", "READY"].includes(status)) return null;
  const size = compact ? ("lg" as const) : ("default" as const);
  const tap = compact ? "flex-1 rounded-[0.875rem] font-bold" : "h-11 md:h-9";
  const what = orderNumber ?? "this order";

  const run = (task: () => Promise<unknown>, done: string) =>
    start(async () => {
      setError(null);
      try {
        await task();
        toast.success(done);
        setOpen(null);
        setText("");
        router.refresh();
      } catch (e) {
        const words = errorText(e, "Couldn't save. Try again.");
        if (open) setError(words);
        else toast.error(words);
      }
    });
  const sheet = (which: "hand" | "refund") => ({
    open: open === which,
    dirty: which === "refund" && text.trim() !== "",
    busy: pending,
    onOpenChange: (next: boolean) => {
      setOpen(next ? which : null);
      setText("");
      setError(null);
    },
  });
  const problem = error && (
    <p id={`pickup-${deliveryId}-error`} role="alert" className="text-sm font-medium text-destructive">
      {error}
    </p>
  );

  return (
    <div className={compact ? "flex items-center justify-end gap-2" : "flex flex-wrap items-center gap-2"}>
      {status !== "READY" && (
        <Button
          variant="outline"
          size={size}
          className={tap}
          disabled={pending}
          onClick={() => run(() => advanceOutletDelivery(slug, { deliveryId, to: "READY" }), "Ready. The customer has been told.")}
        >
          <ButtonSpinner pending={pending && open === null} />
          Mark ready
        </Button>
      )}
      <SideSheet
        {...sheet("hand")}
        trigger={
          <Button size={size} className={tap} disabled={pending}>
            Hand over
          </Button>
        }
        title={`Hand over ${what}`}
        description="It's already paid for. Ask the customer for the 4-digit code on their order page."
      >
        <form
          className="flex flex-1 flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => handOverOutletPickup(slug, deliveryId, text), "Handed over");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`pickup-${deliveryId}-code`}>Customer&apos;s code</Label>
            <Input
              id={`pickup-${deliveryId}-code`}
              aria-required="true"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              maxLength={4}
              className="h-16 text-center md:h-16 font-mono text-3xl tracking-[0.5em] md:text-3xl"
              value={text}
              onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
              aria-invalid={!!error}
              aria-describedby={error ? `pickup-${deliveryId}-error` : undefined}
            />
            {problem}
          </div>
          <Button type="submit" size="lg" className="mt-auto h-12 w-full" disabled={pending || text.length !== 4} aria-busy={pending}>
            <ButtonSpinner pending={pending} />
            Hand it over
          </Button>
        </form>
      </SideSheet>
      {!compact && canRefund && (
        <SideSheet
          {...sheet("refund")}
          trigger={
            <Button variant="ghost" className={tap} disabled={pending}>
              Can&apos;t hand it over
            </Button>
          }
          title={`Refund ${what}?`}
          description="The customer gets all their money back and the items go back on your shelf count. This can't be undone."
        >
          <form
            className="flex flex-1 flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => refundOutletPickup(slug, deliveryId, text.trim()), "Cancelled. The customer is refunded.");
            }}
          >
            <div className="space-y-2">
              <Label htmlFor={`pickup-${deliveryId}-why`}>Why, for the customer</Label>
              <Input id={`pickup-${deliveryId}-why`} aria-required="true" className="h-12" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. The plant was damaged" />
              {problem}
            </div>
            <Button type="submit" size="lg" variant="destructive" className="mt-auto h-12 w-full" disabled={pending || text.trim().length < 3} aria-busy={pending}>
              <ButtonSpinner pending={pending} />
              Cancel it and refund the customer
            </Button>
          </form>
        </SideSheet>
      )}
    </div>
  );
}
