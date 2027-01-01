"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { acceptOutletDelivery, advanceOutletDelivery, assignOutletRider, rejectOutletDelivery } from "@/lib/actions/outlet-orders";
import { DELIVERY_REJECT_REASONS } from "@/lib/constants";
import { PickupActions } from "@/components/outlet/pickup-actions";
import { errorText } from "@/lib/user-error";

const REASONS = Object.fromEntries(DELIVERY_REJECT_REASONS.map((r) => [r, r]));

/** The one next step a row can take in place; anything with more to fill in opens the order. */
const NEXT: Record<string, { to: string; label: string } | undefined> = {
  ACCEPTED: { to: "PREPARING", label: "Start preparing" },
  PREPARING: { to: "READY", label: "Mark packed" },
  DELIVERY_FAILED: { to: "READY", label: "Send again" },
};

function useRun() {
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const router = useRouter();
  const run = (key: string, task: () => Promise<unknown>, done: string, after?: () => void) => {
    setBusy(key);
    start(async () => {
      try {
        await task();
        toast.success(done);
        after?.();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
      } finally {
        setBusy(null);
        router.refresh();
      }
    });
  };
  return { busy, run };
}

/** Who takes it, picked on the card. Only while that can still change. */
export function RowRiderPicker({
  slug,
  deliveryId,
  riderId,
  riders,
}: {
  slug: string;
  deliveryId: string;
  riderId: string | null;
  riders: Array<{ id: string; label: string }>;
}) {
  const { busy, run } = useRun();
  if (riders.length === 0) return <span className="text-xs text-muted-foreground">No delivery people yet</span>;
  return (
    <Select
      items={Object.fromEntries(riders.map((r) => [r.id, r.label]))}
      value={riderId ?? ""}
      onValueChange={(v) => v && v !== riderId && run("rider", () => assignOutletRider(slug, { deliveryId, riderId: v }), "Delivery person set")}
      disabled={busy !== null}
    >
      <SelectTrigger aria-label="Delivery person" className="h-11! w-full">
        <SelectValue placeholder="Who will deliver it?" />
      </SelectTrigger>
      <SelectContent>
        {riders.map((r) => (
          <SelectItem key={r.id} value={r.id}>
            {r.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * A card's next step as one button, or a link into the order when the step
 * needs more (an AWB, a reason it failed).
 */
export function DeliveryRowActions({
  slug,
  deliveryId,
  orderNumber,
  status,
  mode,
  riderId,
  canAccept,
  canUpdate,
}: {
  slug: string;
  deliveryId: string;
  orderNumber: string;
  status: string;
  mode: string;
  riderId: string | null;
  canAccept: boolean;
  canUpdate: boolean;
}) {
  const { busy, run } = useRun();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState<string>(DELIVERY_REJECT_REASONS[0]);
  const [note, setNote] = useState("");
  const open = (
    <Button variant="outline" size="lg" className="w-full rounded-[0.875rem] font-bold" asChild>
      <Link href={`/outlet/${slug}/orders/${deliveryId}`}>Open</Link>
    </Button>
  );

  if (status === "OFFERED") {
    if (!canAccept) return open;
    return (
      <div className="flex items-center gap-2">
        <Button size="lg" className="flex-[1.6] rounded-[0.875rem] font-bold" disabled={busy !== null} onClick={() => run("accept", () => acceptOutletDelivery(slug, deliveryId), `${orderNumber} accepted`)}>
          <ButtonSpinner pending={busy === "accept"} />
          Accept
        </Button>
        <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
          <DialogTrigger render={<Button variant="outline" size="lg" className="flex-1 rounded-[0.875rem] bg-pn-ivory font-bold" disabled={busy !== null}>Can&apos;t</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Can&apos;t do {orderNumber}?</DialogTitle>
              <DialogDescription>It goes to another nursery so the customer still gets it.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Why</Label>
                <Select items={REASONS} value={reason} onValueChange={(v) => v && setReason(v)}>
                  <SelectTrigger aria-label="Reason" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DELIVERY_REJECT_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`note-${deliveryId}`}>Note (optional)</Label>
                <Input id={`note-${deliveryId}`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setRejectOpen(false)}>
                Back
              </Button>
              <Button
                variant="destructive"
                disabled={busy !== null}
                onClick={() =>
                  run(
                    "reject",
                    () => rejectOutletDelivery(slug, { deliveryId, reason, ...(note ? { note } : {}) }),
                    "Turned down. It goes to another nursery.",
                    () => setRejectOpen(false)
                  )
                }
              >
                <ButtonSpinner pending={busy === "reject"} />
                Turn down
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (mode === "PICKUP" && canUpdate && status !== "DELIVERED") {
    return <PickupActions compact slug={slug} deliveryId={deliveryId} orderNumber={orderNumber} status={status} canUpdate canRefund={canAccept} />;
  }
  const step = NEXT[status] ?? (status === "READY" && mode === "LOCAL" ? { to: "OUT_FOR_DELIVERY", label: "Out for delivery" } : undefined);
  if (!canUpdate || !step) return open;
  const needsRider = step.to === "OUT_FOR_DELIVERY" && !riderId;
  return (
    <div className="flex items-center gap-2">
      <Button
        size="lg"
        className="flex-1 rounded-[0.875rem] font-bold"
        disabled={busy !== null || needsRider}
        title={needsRider ? "Choose the delivery person first" : undefined}
        onClick={() => run(step.to, () => advanceOutletDelivery(slug, { deliveryId, to: step.to }), `${orderNumber}: ${step.label.toLowerCase()}`)}
      >
        <ButtonSpinner pending={busy === step.to} />
        {step.label}
      </Button>
    </div>
  );
}
