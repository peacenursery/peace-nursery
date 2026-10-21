"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ButtonSpinner } from "@/components/ui/loaders";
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

const STEP_LABELS: Record<string, string> = {
  PREPARING: "Start preparing",
  READY: "Mark packed",
  OUT_FOR_DELIVERY: "Out for delivery",
  SHIPPED: "Mark shipped",
  DELIVERED: "Mark delivered",
};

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
}: {
  slug: string;
  deliveryId: string;
  status: string;
  mode: string;
  canAccept: boolean;
  canUpdate: boolean;
  riders: Array<{ id: string; label: string }>;
  riderId: string | null;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string>(DELIVERY_REJECT_REASONS[0]);
  const [note, setNote] = useState("");
  const [tracking, setTracking] = useState("");
  const [courier, setCourier] = useState("");
  const [failing, setFailing] = useState(false);
  const [failReason, setFailReason] = useState<string>(DELIVERY_FAIL_REASONS[0]);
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
        toast.error(error instanceof Error ? error.message : "Could not save");
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  }

  if (status === "OFFERED") {
    if (!canAccept) return <p className="text-sm text-muted-foreground">Waiting for a manager to accept</p>;
    return rejecting ? (
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            "reject",
            () => rejectOutletDelivery(slug, { deliveryId, reason, ...(note ? { note } : {}) }),
            "Turned down. We'll send it to another nursery."
          );
        }}
      >
        <Select items={REASONS} value={reason} onValueChange={(v) => v && setReason(v)}>
          <SelectTrigger aria-label="Reason" className="w-56">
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
        <Input
          aria-label="Note (optional)"
          placeholder="Note (optional)"
          className="w-56"
          value={note}
          maxLength={300}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button type="submit" variant="destructive" disabled={busy !== null}>
          <ButtonSpinner pending={busy === "reject"} />
          Turn down
        </Button>
        <Button type="button" variant="ghost" onClick={() => setRejecting(false)}>
          Back
        </Button>
      </form>
    ) : (
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy !== null}
          onClick={() => run("accept", () => acceptOutletDelivery(slug, deliveryId), "Accepted")}
        >
          <ButtonSpinner pending={busy === "accept"} />
          Accept
        </Button>
        <Button variant="outline" disabled={busy !== null} onClick={() => setRejecting(true)}>
          Can&apos;t do it
        </Button>
      </div>
    );
  }

  if (!canUpdate) return null;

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

  if (failing) {
    return (
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run("fail", () => failOutletDelivery(slug, { deliveryId, reason: failReason }), "Marked as not delivered");
          setFailing(false);
        }}
      >
        <Select items={FAIL_REASONS} value={failReason} onValueChange={(v) => v && setFailReason(v)}>
          <SelectTrigger aria-label="Why" className="w-60">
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
        <Button type="submit" variant="destructive" disabled={busy !== null}>
          <ButtonSpinner pending={busy === "fail"} />
          Couldn&apos;t deliver
        </Button>
        <Button type="button" variant="ghost" onClick={() => setFailing(false)}>
          Back
        </Button>
      </form>
    );
  }

  return (
    <div className="space-y-2">
    {canPickRider && (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {riders.length === 0 ? (
          <span className="text-muted-foreground">Invite a rider from Team to send this out.</span>
        ) : (
          <Select
            items={Object.fromEntries(riders.map((r) => [r.id, r.label]))}
            value={riderId ?? ""}
            onValueChange={(v) =>
              v && v !== riderId && run("rider", () => assignOutletRider(slug, { deliveryId, riderId: v }), "Rider set")
            }
          >
            <SelectTrigger aria-label="Rider" className="w-56">
              <SelectValue placeholder="Choose the rider" />
            </SelectTrigger>
            <SelectContent>
              {riders.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    )}
    {(next || canFail || status === "DELIVERY_FAILED") && (
    <div className="flex flex-wrap items-end gap-2">
    {next && (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          next,
          () =>
            advanceOutletDelivery(slug, {
              deliveryId,
              to: next,
              ...(next === "SHIPPED" ? { trackingNumber: tracking, ...(courier ? { courierName: courier } : {}) } : {}),
            }),
          "Updated"
        );
      }}
    >
      {next === "SHIPPED" && (
        <>
          <Input
            aria-label="AWB number"
            placeholder="AWB number"
            className="w-48"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            required
          />
          <Input
            aria-label="Courier"
            placeholder="Courier (optional)"
            className="w-40"
            value={courier}
            onChange={(e) => setCourier(e.target.value)}
          />
        </>
      )}
      <Button type="submit" disabled={busy !== null}>
        <ButtonSpinner pending={busy === next} />
        {status === "DELIVERY_FAILED" ? "Send it again" : STEP_LABELS[next]}
      </Button>
    </form>
    )}
    {canFail && (
      <Button variant="outline" disabled={busy !== null} onClick={() => setFailing(true)}>
        {mode === "COURIER" ? "Courier sent it back" : "Couldn't deliver"}
      </Button>
    )}
    {status === "DELIVERY_FAILED" && canAccept && (
      <Button
        variant="outline"
        disabled={busy !== null}
        onClick={() =>
          run("return", () => returnOutletDelivery(slug, deliveryId), "Taken back. The customer is refunded.")
        }
      >
        <ButtonSpinner pending={busy === "return"} />
        Take it back and refund
      </Button>
    )}
    </div>
    )}
    </div>
  );
}
