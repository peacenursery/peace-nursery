"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  acceptOutletDelivery,
  advanceOutletDelivery,
  assignOutletRider,
  failOutletDelivery,
  rejectOutletDelivery,
  returnOutletDelivery,
} from "@/lib/actions/outlet-orders";
import { DELIVERY_FAIL_REASONS, DELIVERY_REJECT_REASONS } from "@/lib/constants";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PickupActions } from "@/components/outlet/pickup-actions";
import { errorText } from "@/lib/user-error";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

const STEP_LABELS: Record<string, string> = {
  PREPARING: "Start preparing",
  READY: "Mark packed",
  OUT_FOR_DELIVERY: "Out for delivery",
  SHIPPED: "Mark shipped",
  DELIVERED: "Mark delivered",
};

/** The order page's own buttons: big, side by side, full width on a phone. */
const tap = "h-13 rounded-[0.875rem] px-6 text-[0.9375rem] font-bold max-sm:w-full";

const REASONS = Object.fromEntries(DELIVERY_REJECT_REASONS.map((r) => [r, r]));
const FAIL_REASONS = Object.fromEntries(DELIVERY_FAIL_REASONS.map((r) => [r, r]));

/** What an outlet can do with one of its deliveries right now. */
export function DeliveryActions({
  slug,
  deliveryId,
  status,
  mode,
  canAccept,
  canUpdate,
  riders,
  riderId,
  left,
}: {
  slug: string;
  deliveryId: string;
  status: string;
  mode: string;
  canAccept: boolean;
  canUpdate: boolean;
  riders: Array<{ id: string; label: string; note: string }>;
  riderId: string | null;
  /** Items not ticked into the bag yet: "packed" waits for them. */
  left: number;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string>(DELIVERY_REJECT_REASONS[0]);
  const [note, setNote] = useState("");
  const [tracking, setTracking] = useState("");
  const [courier, setCourier] = useState("");
  const [failing, setFailing] = useState(false);
  const [failReason, setFailReason] = useState<string>(DELIVERY_FAIL_REASONS[0]);
  const [shipping, setShipping] = useState(false);
  const [, startTransition] = useTransition();
  const router = useRouter();

  function run(key: string, task: () => Promise<unknown>, done: string) {
    setBusy(key);
    startTransition(async () => {
      try {
        await task();
        toast.success(done);
        router.refresh();
      } catch (error) {
        toast.error(errorText(error, "Could not save"));
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  }

  if (status === "OFFERED") {
    if (!canAccept) return <p className="text-sm text-muted-foreground">Waiting for a manager to accept</p>;
    return (
      <div className="flex flex-wrap gap-2">
        <Button
          className={tap}
          disabled={busy !== null}
          onClick={() => run("accept", () => acceptOutletDelivery(slug, deliveryId), "Accepted")}
        >
          <ButtonSpinner pending={busy === "accept"} />
          Accept
        </Button>
        <Dialog open={rejecting} onOpenChange={setRejecting}>
          <DialogTrigger render={<Button variant="outline" className={tap} disabled={busy !== null}>Can&apos;t do it</Button>} />
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Can&apos;t do this order?</DialogTitle>
              <DialogDescription>It goes to another nursery so the customer still gets it.</DialogDescription>
            </DialogHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  "reject",
                  () => rejectOutletDelivery(slug, { deliveryId, reason, ...(note ? { note } : {}) }),
                  "Turned down. We'll send it to another nursery."
                );
                setRejecting(false);
              }}
            >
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
                <Label htmlFor={`reject-note-${deliveryId}`}>Note (optional)</Label>
                <Input id={`reject-note-${deliveryId}`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
                  Back
                </Button>
                <Button type="submit" variant="destructive" disabled={busy !== null}>
                  <ButtonSpinner pending={busy === "reject"} />
                  Turn down
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  if (!canUpdate) return null;
  if (mode === "PICKUP") return <PickupActions slug={slug} deliveryId={deliveryId} status={status} canUpdate canRefund={canAccept} />;

  // A rider's drop is closed by the rider with the customer's OTP; the
  // outlet only hears when it couldn't be handed over.
  const next =
    status === "ACCEPTED"
      ? "PREPARING"
      : status === "PREPARING"
        ? "READY"
        : status === "READY"
          ? mode === "COURIER"
            ? "SHIPPED"
            : "OUT_FOR_DELIVERY"
          : status === "SHIPPED"
            ? "DELIVERED"
            : status === "DELIVERY_FAILED"
              ? "READY"
              : null;
  const canPickRider = mode === "LOCAL" && ["ACCEPTED", "PREPARING", "READY", "DELIVERY_FAILED"].includes(status);
  const canFail = status === "OUT_FOR_DELIVERY" || status === "SHIPPED";

  return (
    <div className="space-y-5">
      {canPickRider &&
        (riders.length === 0 ? (
          <p className="text-sm text-muted-foreground">Invite a delivery person from Team to send this out.</p>
        ) : (
          <fieldset disabled={busy !== null}>
            <legend className="mb-3 text-[1.0625rem] font-bold">Who will deliver it?</legend>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {riders.map((r) => {
                const on = r.id === riderId;
                return (
                  <label
                    key={r.id}
                    className={cn(
                      "flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl border-2 px-3 py-2 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-primary/40",
                      on ? "border-primary bg-pn-green-100" : "border-transparent bg-pn-cream hover:bg-pn-sage-100"
                    )}
                  >
                    <input
                      type="radio"
                      name={`rider-${deliveryId}`}
                      className="sr-only"
                      checked={on}
                      onChange={() => run("rider", () => assignOutletRider(slug, { deliveryId, riderId: r.id }), `${r.label} takes it`)}
                    />
                    <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                      {r.label.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.label}</span>
                      <span className="block text-[0.8125rem] text-pn-neutral-650">{r.note}</span>
                    </span>
                    {on && <Check className="size-5 shrink-0 text-primary" aria-hidden />}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      {(next || canFail || status === "DELIVERY_FAILED") && (
        <div className="flex flex-wrap items-center gap-2">
          {next && next !== "SHIPPED" && (
            <Button
              className={tap}
              disabled={busy !== null || left > 0 || (next === "OUT_FOR_DELIVERY" && !riderId)}
              onClick={() => run(next, () => advanceOutletDelivery(slug, { deliveryId, to: next }), "Updated")}
            >
              <ButtonSpinner pending={busy === next} />
              {status === "DELIVERY_FAILED"
                ? "Send it again"
                : left > 0
                  ? `Tick ${left} more item${left === 1 ? "" : "s"} to finish`
                  : next === "OUT_FOR_DELIVERY" && !riderId
                    ? "Choose who delivers it"
                    : STEP_LABELS[next]}
            </Button>
          )}
          {next === "SHIPPED" && (
            <Dialog open={shipping} onOpenChange={setShipping}>
              <DialogTrigger render={<Button className={tap} disabled={busy !== null}>Mark shipped</Button>} />
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Handed to the courier</DialogTitle>
                  <DialogDescription>The customer gets the AWB number to track it.</DialogDescription>
                </DialogHeader>
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(
                      "SHIPPED",
                      () =>
                        advanceOutletDelivery(slug, {
                          deliveryId,
                          to: "SHIPPED",
                          trackingNumber: tracking,
                          ...(courier ? { courierName: courier } : {}),
                        }),
                      "Marked shipped"
                    );
                    setShipping(false);
                  }}
                >
                  <div className="space-y-1.5">
                    <Label htmlFor={`awb-${deliveryId}`}>AWB number</Label>
                    <Input id={`awb-${deliveryId}`} value={tracking} onChange={(e) => setTracking(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`courier-${deliveryId}`}>Courier (optional)</Label>
                    <Input id={`courier-${deliveryId}`} value={courier} onChange={(e) => setCourier(e.target.value)} />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={() => setShipping(false)}>
                      Back
                    </Button>
                    <Button type="submit" disabled={busy !== null || !tracking.trim()}>
                      <ButtonSpinner pending={busy === "SHIPPED"} />
                      Mark shipped
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          )}
          {canFail && (
            <Dialog open={failing} onOpenChange={setFailing}>
              <DialogTrigger
                render={
                  <Button variant="outline" className={tap} disabled={busy !== null}>
                    {mode === "COURIER" ? "Courier sent it back" : "Couldn't deliver"}
                  </Button>
                }
              />
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{mode === "COURIER" ? "Courier sent it back" : "Couldn't deliver"}</DialogTitle>
                  <DialogDescription>You can send it again, or take it back and the customer is refunded.</DialogDescription>
                </DialogHeader>
                <form
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run("fail", () => failOutletDelivery(slug, { deliveryId, reason: failReason }), "Marked as not delivered");
                    setFailing(false);
                  }}
                >
                  <div className="space-y-1.5">
                    <Label>Why</Label>
                    <Select items={FAIL_REASONS} value={failReason} onValueChange={(v) => v && setFailReason(v)}>
                      <SelectTrigger aria-label="Why" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DELIVERY_FAIL_REASONS.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" onClick={() => setFailing(false)}>
                      Back
                    </Button>
                    <Button type="submit" variant="destructive" disabled={busy !== null}>
                      <ButtonSpinner pending={busy === "fail"} />
                      Couldn&apos;t deliver
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          )}
          {status === "DELIVERY_FAILED" && canAccept && (
            <ConfirmDialog
              trigger={
                <Button variant="outline" className={tap} disabled={busy !== null}>
                  Take it back and refund
                </Button>
              }
              title="Take this order back?"
              confirm="Take it back and refund"
              cancel="Leave it"
              destructive
              onConfirm={async () => {
                await returnOutletDelivery(slug, deliveryId);
                toast.success("Taken back. The customer is refunded.");
                router.refresh();
              }}
            >
              The delivery is cancelled, the plants go back in your stock and the customer gets back whatever they paid. To try once more, use Send again.
            </ConfirmDialog>
          )}
        </div>
      )}
    </div>
  );
}
